import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  Activity as ActivityIcon,
  AlertTriangle,
  Bot,
  Check,
  ChevronRight,
  Clock,
  Crown as CrownIcon,
  Flame,
  Heart,
  History,
  Play,
  Search,
  Share2,
  Sparkles,
  Star,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { AppLanguage, Participant } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { GameLogoArtwork, type UnifiedGameId } from './GameLogos';
import { ArcadeGameDetails } from './ArcadeGameDetails';
import {
  loadEnhancedGameLibrary,
  saveEnhancedGameLibrary,
  recordGameOpenEnhanced,
  toggleGameFavoriteEnhanced,
  getLevelFromXp,
  type EnhancedGameLibrary,
} from './gameLibraryEnhanced';
import { GameXpHud } from './GameXpHud';

export type GameCategoryFilter = 'all' | 'arcade' | 'party' | 'board';

export interface GameCatalogEntry {
  id: UnifiedGameId;
  category: Exclude<GameCategoryFilter, 'all'>;
  title: string;
  meta: string;
  playersHint: string;
  accentBorder: string;
  backdropClass: string;
  tier?: 'common' | 'rare' | 'epic' | 'legendary';
  tags?: string[];
}

interface GamesHubLobbyProps {
  lang: AppLanguage;
  roomId?: string;
  participants: Participant[];
  hubMode: 'online' | 'offline';
  onChangeHubMode: (mode: 'online' | 'offline') => void;
  isLiveGame: (gameId: UnifiedGameId) => boolean;
  onOpenGame: (gameId: UnifiedGameId) => void;
  onInviteGame: (gameId: UnifiedGameId) => Promise<void>;
  inviteCopied: boolean;
}

const TIER_STYLES: Record<'common' | 'rare' | 'epic' | 'legendary', { border: string; glow: string; badge: string; text: string }> = {
  common: { border: 'border-white/[0.08]', glow: '', badge: 'bg-white/[0.06] text-zinc-400', text: 'text-zinc-400' },
  rare: { border: 'border-[#38BDF8]/40', glow: 'shadow-[0_0_16px_rgba(56,189,248,0.25)]', badge: 'bg-[#38BDF8]/15 text-[#38BDF8]', text: 'text-[#38BDF8]' },
  epic: { border: 'border-[#A855F7]/50', glow: 'shadow-[0_0_20px_rgba(168,85,247,0.35)]', badge: 'bg-[#A855F7]/15 text-[#A855F7]', text: 'text-[#A855F7]' },
  legendary: { border: 'border-[#F43F5E]/60', glow: 'shadow-[0_0_24px_rgba(244,63,254,0.45)]', badge: 'bg-[#F43F5E]/15 text-[#F43F5E]', text: 'text-[#F43F5E]' },
};

const tierOf = (id: UnifiedGameId): 'common' | 'rare' | 'epic' | 'legendary' => {
  const legendary: UnifiedGameId[] = ['auraar', 'racing3d', 'motiontv', 'soccerpong', 'headsoccer', 'sms3d'];
  const epic: UnifiedGameId[] = ['pool', 'chess', 'poker', 'blackjack', 'penalty', 'pingpong', 'gyrobowling', 'gyrotennis', 'gyrolab'];
  const rare: UnifiedGameId[] = ['pinturillo', 'parchis', 'uno', 'chapas', 'hexgl', 'arkanoid', 'bomberman', 'tvtrivia'];
  if (legendary.includes(id)) return 'legendary';
  if (epic.includes(id)) return 'epic';
  if (rare.includes(id)) return 'rare';
  return 'common';
};

export const GamesHubLobby: React.FC<GamesHubLobbyProps> = ({
  lang,
  roomId,
  participants,
  hubMode,
  onChangeHubMode,
  isLiveGame,
  onOpenGame,
  onInviteGame,
  inviteCopied,
}) => {
  const [activeCategory, setActiveCategory] = useState<GameCategoryFilter>('all');
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [detailGameId, setDetailGameId] = useState<UnifiedGameId | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [library, setLibrary] = useState<EnhancedGameLibrary>(loadEnhancedGameLibrary);
  const [showAchievements, setShowAchievements] = useState(false);

  useEffect(() => {
    saveEnhancedGameLibrary(library);
  }, [library]);

  const openGame = (id: UnifiedGameId) => {
    setLibrary((previous) => recordGameOpenEnhanced(previous, id));
    triggerHaptic('light');
    onOpenGame(id);
  };

  useEffect(() => {
    let cancelled = false;
    void import('./arcade/arcadeAnimations').then(({ animateStaggerCards }) => {
      if (!cancelled) animateStaggerCards(gridRef.current, '.nc-game-card');
    });
    return () => { cancelled = true; };
  }, [activeCategory]);

  const gameCatalog: GameCatalogEntry[] = [
    {
      id: 'auraar',
      category: 'arcade',
      title: pickLang(lang, { es: 'AURA AR 3.0 PRO · Manos IA', ca: 'AURA AR 3.0 PRO · Mans IA', en: 'AURA AR 3.0 PRO · Hand AI' }),
      meta: pickLang(lang, { es: '7 modos AR (Pintura Mandala, Cyber Slice, Neon Targets 60s, Magia, Gravedad 0 y Portales)', ca: '7 modes AR (Pintura Mandala, Cyber Slice, Neon Targets 60s, Màgia, Gravetat 0 i Portals)', en: '7 AR modes (Mandala Paint, Cyber Slice, Neon Targets 60s, Magic, Zero-G & Portals)' }),
      playersHint: 'AR · 7 Modos',
      accentBorder: 'hover:border-cyan-400/90',
      backdropClass: 'from-[#041D2E] via-[#1B0B3B] to-[#0B1224]',
      tier: 'legendary',
      tags: ['AR', 'Cámara IA', 'Nuevo'],
    },
    {
      id: 'motiontv',
      category: 'arcade',
      title: pickLang(lang, { es: 'Motion Arena AR · Cámara HD', ca: 'Motion Arena AR · Càmera HD', en: 'Motion Arena AR · HD Camera' }),
      meta: pickLang(lang, { es: 'Cámara móvil HD en vivo · 5 minijuegos manos y cara', ca: 'Càmera mòbil HD en directe · 5 minijocs mans i cara', en: 'Live HD phone cam · 5 hand & face AR games' }),
      playersHint: 'AR HD',
      accentBorder: 'hover:border-cyan-400/80',
      backdropClass: 'from-[#062238] via-[#1C0F3D] to-[#290B24]',
      tier: 'legendary',
      tags: ['AR', 'Cámara', 'Multijugador'],
    },
    {
      id: 'racing3d',
      category: 'arcade',
      title: pickLang(lang, { es: 'Nitro GP', ca: 'Nitro GP', en: 'Nitro GP' }),
      meta: pickLang(lang, { es: 'Gráficos 3D · Carreras arcade', ca: 'Gràfics 3D · Curses arcade', en: '3D Graphics · Arcade racing' }),
      playersHint: '3D · 1P',
      accentBorder: 'hover:border-cyan-400/70',
      backdropClass: 'from-[#160D38] via-[#0E1B3A] to-[#0B0D14]',
      tier: 'legendary',
      tags: ['3D', 'Carreras', 'Turbo'],
    },
    {
      id: 'gyrohockey',
      category: 'arcade',
      title: pickLang(lang, { es: 'Neon Air Hockey Gyro', ca: 'Neon Air Hockey Gyro', en: 'Neon Air Hockey Gyro' }),
      meta: pickLang(lang, { es: 'Air Hockey · Giroscopio móvil QR', ca: 'Air Hockey · Giroscopi mòbil QR', en: 'Air Hockey · Phone gyro QR' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-cyan-400/75',
      backdropClass: 'from-[#082442] via-[#1B0D3A] to-[#0B0D14]',
      tier: 'rare',
      tags: ['3D', 'Deportivo', '1v1'],
    },
    {
      id: 'gyrospace',
      category: 'arcade',
      title: pickLang(lang, { es: 'Galaxia Interceptor Gyro', ca: 'Galàxia Interceptor Gyro', en: 'Galaxy Interceptor Gyro' }),
      meta: pickLang(lang, { es: 'Nave espacial · Giroscopio móvil', ca: 'Nau espacial · Giroscopi mòbil', en: 'Starfighter · Phone gyro tilt' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-purple-400/75',
      backdropClass: 'from-[#2A114F] via-[#121636] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Espacio', 'Disparos', 'Gyro'],
    },
    {
      id: 'gyrobowling',
      category: 'arcade',
      title: pickLang(lang, { es: 'Bolos Pro 3D Gyro', ca: 'Bitlles Pro 3D Gyro', en: 'Pro 3D Gyro Bowling' }),
      meta: pickLang(lang, { es: 'Bolos 3D · Giroscopio móvil 2P', ca: 'Bitlles 3D · Giroscopi mòbil 2P', en: '3D Bowling · 2P Phone gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-amber-400/75',
      backdropClass: 'from-[#3D220A] via-[#1B122E] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Deportivo', '3D', '2P'],
    },
    {
      id: 'gyrotennis',
      category: 'arcade',
      title: pickLang(lang, { es: 'Tenis Slam Pro 2P', ca: 'Tennis Slam Pro 2P', en: 'Tennis Slam Pro 2P' }),
      meta: pickLang(lang, { es: 'Raqueta Wii Gyro · 1P/2P', ca: 'Raqueta Wii Gyro · 1P/2P', en: 'Wii Gyro Racket · 1P/2P' }),
      playersHint: '2P',
      accentBorder: 'hover:border-lime-400/75',
      backdropClass: 'from-[#0D381F] via-[#102138] to-[#0B0D14]',
      tier: 'epic',
      tags: ['Deportivo', 'Raqueta', '2P'],
    },
    {
      id: 'gyrolab',
      category: 'arcade',
      title: pickLang(lang, { es: 'Laberinto Esfera 3D', ca: 'Laberint Esfera 3D', en: 'Sphere Labyrinth 3D' }),
      meta: pickLang(lang, { es: 'Inclina tablero · Estrellas · Gyro', ca: 'Inclina tauler · Estrelles · Gyro', en: 'Tilt board · Stars · Phone gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-cyan-400/75',
      backdropClass: 'from-[#2C1810] via-[#131D36] to-[#0B0D14]',
      tier: 'epic',
      tags: ['Puzzle', '3D', 'Gyro'],
    },
    {
      id: 'sms3d',
      category: 'arcade',
      title: pickLang(lang, { es: 'SmashSphere 3D', ca: 'SmashSphere 3D', en: 'SmashSphere 3D' }),
      meta: pickLang(lang, { es: 'Bola de demolición · Física 3D · Destruye bloques', ca: 'Bola de demolició · Física 3D · Destrueix blocs', en: 'Demolition ball · 3D physics · Smash blocks' }),
      playersHint: '3D · 1P',
      accentBorder: 'hover:border-[#f43f5e]/80',
      backdropClass: 'from-[#1e1b4b] via-[#120a2e] to-[#0b0d14]',
      tier: 'epic',
      tags: ['3D', 'Física', 'Acción'],
    },
    {
      id: 'pingpong',
      category: 'arcade',
      title: pickLang(lang, { es: 'Ping Pong Pro 2P', ca: 'Ping Pong Pro 2P', en: 'Ping Pong Pro 2P' }),
      meta: pickLang(lang, { es: 'Raqueta Móvil 2P · Giroscopio', ca: 'Raqueta Mòbil 2P · Giroscopi', en: '2P Phone Racket · Gyroscope' }),
      playersHint: '2P',
      accentBorder: 'hover:border-rose-400/75',
      backdropClass: 'from-[#063829] via-[#0F1B33] to-[#0B0D14]',
      tier: 'epic',
      tags: ['Deportivo', 'Raqueta', '2P'],
    },
    {
      id: 'soccerpong',
      category: 'arcade',
      title: pickLang(lang, { es: 'Fútbol Pong 3D', ca: 'Futbol Pong 3D', en: 'Soccer Pong 3D' }),
      meta: pickLang(lang, { es: 'Estadio 3D · 1P / 2P Móvil', ca: 'Estadi 3D · 1P / 2P Mòbil', en: '3D Pitch · 1P / 2P Mobile' }),
      playersHint: '1P/2P',
      accentBorder: 'hover:border-emerald-400/75',
      backdropClass: 'from-[#166534] via-[#1E293B] to-[#0B0D14]',
      tier: 'legendary',
      tags: ['Fútbol', '3D', 'Arcade'],
    },
    {
      id: 'penalty',
      category: 'arcade',
      title: pickLang(lang, { es: 'Penaltis Mundial Pro', ca: 'Penals Mundial Pro', en: 'World Cup Penalties' }),
      meta: pickLang(lang, { es: '10 países · Móvil 2P · Rosca 8s', ca: '10 països · Mòbil 2P · Rosca 8s', en: '10 nations · 2P Mobile · Curve 8s' }),
      playersHint: '1P/2P',
      accentBorder: 'hover:border-emerald-400/70',
      backdropClass: 'from-[#0D2B24] via-[#10263A] to-[#0B0D14]',
      tier: 'epic',
      tags: ['Fútbol', 'Penaltis', 'Mundial'],
    },
    {
      id: 'headsoccer',
      category: 'arcade',
      title: pickLang(lang, { es: 'Fútbol Cabezones', ca: 'Futbol Capgrossos', en: 'Head Soccer' }),
      meta: pickLang(lang, { es: 'Estadio 1v1 · 60s · IA', ca: 'Estadi 1v1 · 60s · IA', en: '1v1 Stadium · 60s · AI' }),
      playersHint: '1v1',
      accentBorder: 'hover:border-sky-400/65',
      backdropClass: 'from-[#0D1E3A] via-[#10263A] to-[#0B0D14]',
      tier: 'legendary',
      tags: ['Fútbol', '1v1', 'IA'],
    },
    {
      id: 'pool',
      category: 'arcade',
      title: pickLang(lang, { es: 'Billar Bola 8', ca: 'Billar Bola 8', en: '8-Ball Pool' }),
      meta: pickLang(lang, { es: '1v1 · Física pro · IA', ca: '1v1 · Física pro · IA', en: '1v1 · Pro physics · AI' }),
      playersHint: '1v1',
      accentBorder: 'hover:border-emerald-400/60',
      backdropClass: 'from-[#0B3B2E] via-[#082920] to-[#0B0D14]',
      tier: 'epic',
      tags: ['Billar', 'Deportivo', '1v1'],
    },
    {
      id: 'poker',
      category: 'party',
      title: pickLang(lang, { es: 'Póker Hold’em', ca: 'Pòquer Hold’em', en: 'Texas Hold’em' }),
      meta: pickLang(lang, { es: 'No-Limit · 2–6 jug. · Bots', ca: 'No-Limit · 2–6 jug. · Bots', en: 'No-Limit · 2–6 pl. · Bots' }),
      playersHint: '2–6',
      accentBorder: 'hover:border-[#8B5CF6]/70',
      backdropClass: 'from-[#2A1348] via-[#190B2E] to-[#0B0D14]',
      tier: 'epic',
      tags: ['Cartas', 'Casino', 'Multijugador'],
    },
    {
      id: 'blackjack',
      category: 'party',
      title: 'Blackjack 21',
      meta: pickLang(lang, { es: 'Casino vs Crupier · 3:2', ca: 'Casino vs Crupier · 3:2', en: 'Casino vs Dealer · 3:2' }),
      playersHint: '1–4',
      accentBorder: 'hover:border-emerald-400/65',
      backdropClass: 'from-[#0D3829] via-[#08241B] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Cartas', 'Casino', 'IA'],
    },
    {
      id: 'chapas',
      category: 'arcade',
      title: pickLang(lang, { es: 'Fútbol Chapas', ca: 'Futbol Xapes', en: 'Soccer Caps' }),
      meta: pickLang(lang, { es: 'Estadio · 1v1 / 2v2 · IA', ca: 'Estadi · 1v1 / 2v2 · IA', en: 'Stadium · 1v1 / 2v2 · AI' }),
      playersHint: '1v1',
      accentBorder: 'hover:border-lime-400/60',
      backdropClass: 'from-[#1B4214] via-[#132E10] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Fútbol', 'Arcade', '2v2'],
    },
    {
      id: 'uno',
      category: 'party',
      title: 'UNO',
      meta: pickLang(lang, { es: '2–4 jugadores · 108 cartas', ca: '2–4 jugadors · 108 cartes', en: '2–4 players · 108 cards' }),
      playersHint: '2–4',
      accentBorder: 'hover:border-rose-400/60',
      backdropClass: 'from-[#2A101B] via-[#1B0D17] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Cartas', 'Familia', 'Multijugador'],
    },
    {
      id: 'parchis',
      category: 'party',
      title: pickLang(lang, { es: 'Parchís', ca: 'Parxís', en: 'Parchís' }),
      meta: pickLang(lang, { es: 'Hasta 4 jugadores · Bots', ca: 'Fins a 4 jugadors · Bots', en: 'Up to 4 players · Bots' }),
      playersHint: '2–4',
      accentBorder: 'hover:border-[#8B5CF6]/70',
      backdropClass: 'from-[#1F1638] via-[#141326] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Tablero', 'Familia', 'Dados'],
    },
    {
      id: 'pinturillo',
      category: 'party',
      title: 'Pinturillo',
      meta: pickLang(lang, { es: 'Dibuja y adivina · 2–6 jug.', ca: 'Dibuixa i endevina · 2–6', en: 'Draw & guess · 2–6 pl.' }),
      playersHint: '2–6',
      accentBorder: 'hover:border-sky-400/60',
      backdropClass: 'from-[#102235] via-[#0F1726] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Dibujo', 'Party', 'Multijugador'],
    },
    {
      id: 'chess',
      category: 'board',
      title: pickLang(lang, { es: 'Ajedrez', ca: 'Escacs', en: 'Chess' }),
      meta: pickLang(lang, { es: 'FIDE · 1v1 y contra IA', ca: 'FIDE · 1v1 i contra IA', en: 'FIDE · 1v1 & vs AI' }),
      playersHint: '1v1',
      accentBorder: 'hover:border-amber-300/55',
      backdropClass: 'from-[#221D19] via-[#17161E] to-[#0B0D14]',
      tier: 'epic',
      tags: ['Estrategia', 'Clásico', '1v1'],
    },
    {
      id: 'checkers',
      category: 'board',
      title: pickLang(lang, { es: 'Damas', ca: 'Dames', en: 'Checkers' }),
      meta: pickLang(lang, { es: '8×8 · Captura múltiple · IA', ca: '8×8 · Captura múltiple · IA', en: '8×8 · Multi-jump · AI' }),
      playersHint: '1v1',
      accentBorder: 'hover:border-rose-400/60',
      backdropClass: 'from-[#28131D] via-[#191119] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Tablero', 'Clásico', '1v1'],
    },
    {
      id: 'connect4',
      category: 'board',
      title: pickLang(lang, { es: 'Conecta 4', ca: 'Connecta 4', en: 'Connect 4' }),
      meta: pickLang(lang, { es: '7×6 · 1v1 y contra IA', ca: '7×6 · 1v1 i contra IA', en: '7×6 · 1v1 & vs AI' }),
      playersHint: '1v1',
      accentBorder: 'hover:border-blue-400/60',
      backdropClass: 'from-[#111D3B] via-[#101528] to-[#0B0D14]',
      tier: 'rare',
      tags: ['Tablero', 'Rápido', '1v1'],
    },
    {
      id: 'tetris',
      category: 'arcade',
      title: 'Tetris Sprint TV',
      meta: pickLang(lang, { es: 'Puzzle 10×20 · 7-bag · Caída', ca: 'Puzzle 10×20 · 7-bag · Caiguda', en: '10×20 Puzzle · 7-bag · Drop' }),
      playersHint: '1P',
      accentBorder: 'hover:border-purple-400/70',
      backdropClass: 'from-[#221048] via-[#121636] to-[#0B0D14]',
      tier: 'common',
      tags: ['Puzzle', 'Clásico', '1P'],
    },
    {
      id: 'pacman',
      category: 'arcade',
      title: 'Pac-Man Arcade HD',
      meta: pickLang(lang, { es: 'Laberinto · Fantasmas · Giroscopio', ca: 'Laberint · Fantasmes · Giroscopi', en: 'Maze · Ghosts · Phone gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-yellow-400/70',
      backdropClass: 'from-[#261D07] via-[#13182E] to-[#0B0D14]',
      tier: 'common',
      tags: ['Arcade', 'Clásico', 'Gyro'],
    },
    {
      id: 'bomberman',
      category: 'party',
      title: 'Bomberman Party Arena',
      meta: pickLang(lang, { es: 'Bombas · 3 bots IA · Giroscopio', ca: 'Bombes · 3 bots IA · Giroscopi', en: 'Bombs · 3 AI bots · Gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-orange-400/70',
      backdropClass: 'from-[#12331E] via-[#27160B] to-[#0B0D14]',
      tier: 'common',
      tags: ['Acción', 'Multijugador', 'Gyro'],
    },
    {
      id: 'tvtrivia',
      category: 'party',
      title: 'Riffan TV Quiz Show',
      meta: pickLang(lang, { es: '1–4 sofá · 5 categorías · 50/50', ca: '1–4 sofà · 5 categories · 50/50', en: '1–4 couch · 5 categories · 50/50' }),
      playersHint: '1–4',
      accentBorder: 'hover:border-violet-400/70',
      backdropClass: 'from-[#2D144F] via-[#15183A] to-[#0B0D14]',
      tier: 'common',
      tags: ['Trivia', 'Party', 'Sofá'],
    },
    {
      id: 'hexgl',
      category: 'arcade',
      title: 'HexGL Hover 3D',
      meta: pickLang(lang, { es: 'Nave 3D · Turbo · Giroscopio', ca: 'Nau 3D · Turbo · Giroscopi', en: '3D Hover · Turbo · Phone gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-cyan-400/70',
      backdropClass: 'from-[#092940] via-[#141736] to-[#0B0D14]',
      tier: 'common',
      tags: ['3D', 'Carreras', 'Gyro'],
    },
    {
      id: 'hextris',
      category: 'arcade',
      title: 'Hextris Neon TV',
      meta: pickLang(lang, { es: 'Hexágono giratorio · Combos 3+', ca: 'Hexàgon giratori · Combos 3+', en: 'Rotating hex · 3+ combos' }),
      playersHint: '1P',
      accentBorder: 'hover:border-pink-400/70',
      backdropClass: 'from-[#2F1035] via-[#161233] to-[#0B0D14]',
      tier: 'common',
      tags: ['Puzzle', 'Neón', '1P'],
    },
    {
      id: 'game2048',
      category: 'arcade',
      title: '2048 TV Edition',
      meta: pickLang(lang, { es: 'Tablero 4×4 · Deshacer · Récord', ca: 'Tauler 4×4 · Desfer · Rècord', en: '4×4 Grid · Undo · Best' }),
      playersHint: '1P',
      accentBorder: 'hover:border-amber-400/70',
      backdropClass: 'from-[#2B1F0E] via-[#13192D] to-[#0B0D14]',
      tier: 'common',
      tags: ['Puzzle', 'Números', '1P'],
    },
    {
      id: 'flappy',
      category: 'arcade',
      title: 'Clumsy Bird TV',
      meta: pickLang(lang, { es: 'Agita/inclina · Giroscopio móvil', ca: 'Agita/inclina · Giroscopi mòbil', en: 'Shake/tilt · Phone gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-sky-400/70',
      backdropClass: 'from-[#0C3B59] via-[#102238] to-[#0B0D14]',
      tier: 'common',
      tags: ['Arcade', 'Reflejos', 'Gyro'],
    },
    {
      id: 'arkanoid',
      category: 'arcade',
      title: 'BrickIt Arkanoid',
      meta: pickLang(lang, { es: 'Ladrillos · Láser · Giroscopio', ca: 'Maons · Làser · Giroscopi', en: 'Bricks · Laser · Phone gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-blue-400/70',
      backdropClass: 'from-[#10264F] via-[#13152B] to-[#0B0D14]',
      tier: 'common',
      tags: ['Arcade', 'Ladrillos', 'Gyro'],
    },
    {
      id: 'invaders',
      category: 'arcade',
      title: 'Space Invaders Retro',
      meta: pickLang(lang, { es: 'Oleadas 5×11 · OVNI · Giroscopio', ca: 'Onades 5×11 · OVNI · Giroscopi', en: '5×11 Waves · UFO · Phone gyro' }),
      playersHint: 'GYRO',
      accentBorder: 'hover:border-emerald-400/70',
      backdropClass: 'from-[#0A2B1D] via-[#0E182B] to-[#0B0D14]',
      tier: 'common',
      tags: ['Arcade', 'Disparos', 'Gyro'],
    },
  ];

  const detailGame = gameCatalog.find(game => game.id === detailGameId) || null;
  const activeLiveGame = gameCatalog.find((g) => isLiveGame(g.id)) || null;
  const featuredGame = activeLiveGame || gameCatalog.find(g => g.id === 'racing3d') || gameCatalog[0];
  const categoryCounts = {
    all: gameCatalog.length,
    arcade: gameCatalog.filter((g) => g.category === 'arcade').length,
    party: gameCatalog.filter((g) => g.category === 'party').length,
    board: gameCatalog.filter((g) => g.category === 'board').length,
  };
  const normalizeGameSearch = (value: string) =>
    value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  const search = normalizeGameSearch(query.trim());
  const filteredGames = gameCatalog.filter(
    (g) => (activeCategory === 'all' || g.category === activeCategory)
      && (!favoritesOnly || library.favorites.includes(g.id))
      && (!search || normalizeGameSearch(`${g.title} ${g.meta}`).includes(search))
  );
  const recentGames = library.recent.flatMap((id) => {
    const game = gameCatalog.find((entry) => entry.id === id);
    return game ? [game] : [];
  });
  const showSpotlight = activeCategory === 'all' && !search && !favoritesOnly;

  const dailyChallengeGame = gameCatalog[Math.floor(Date.now() / 86_400_000) % gameCatalog.length];
  const level = getLevelFromXp(library.xp.total);

  // Recommended: games not recently played, sorted by tier rarity
  const recommendedGames = useMemo(() => {
    const recentIds = new Set(library.recent);
    return gameCatalog
      .filter((g) => !recentIds.has(g.id) && g.id !== featuredGame.id)
      .sort((a, b) => {
        const tierOrder: Record<string, number> = { legendary: 4, epic: 3, rare: 2, common: 1 };
        return (tierOrder[b.tier || 'common'] || 0) - (tierOrder[a.tier || 'common'] || 0);
      })
      .slice(0, 4);
  }, [library.recent, featuredGame.id, gameCatalog]);

  return (
    <div className="rtv-games-world w-full max-w-[1600px] mx-auto px-0 sm:px-2 pt-2 sm:pt-4 pb-2 space-y-5 sm:space-y-7 touch-pan-y">
      {/* Achievements Modal Overlay */}
      {showAchievements && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowAchievements(false)}>
          <div className="bg-[#0a0a12]/95 border border-white/[0.14] rounded-2xl p-6 sm:p-8 max-w-lg w-full shadow-[0_24px_60px_rgba(0,0,0,0.9)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-display font-bold text-xl text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#A78BFA]" />
                {pickLang(lang, { es: 'Logros desbloqueados', ca: 'Èxits desbloqueats', en: 'Achievements' })}
              </h3>
              <button
                type="button"
                onClick={() => setShowAchievements(false)}
                className="w-10 h-10 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-300 hover:text-white cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-zinc-400 mb-6">
              {pickLang(lang, { es: 'Completa desafíos para desbloquear logros y subir de nivel.', ca: 'Completa desafíos per desbloquear èxits i pujar de nivell.', en: 'Complete challenges to unlock achievements and level up.' })}
            </p>
            <div className="space-y-3">
              {[
                { id: 'first_steps', title: 'Primeros pasos', desc: 'Abre tu primer juego', icon: <Play className="w-5 h-5" />, color: '#38BDF8' },
                { id: 'five_wins', title: 'Racha de victorias', desc: 'Consigue 5 victorias', icon: <Trophy className="w-5 h-5" />, color: '#FACC15' },
                { id: 'twenty_five_games', title: 'Jugador empedernido', desc: 'Juega 25 partidas', icon: <ActivityIcon className="w-5 h-5" />, color: '#22D3EE' },
                { id: 'twenty_five_wins', title: 'Maestro ganador', desc: 'Consigue 25 victorias', icon: <CrownIcon className="w-5 h-5" />, color: '#A855F7' },
                { id: 'streak_five', title: 'Racha de 5', desc: '5 victorias consecutivas', icon: <Flame className="w-5 h-5" />, color: '#F43F5E' },
                { id: 'centurion', title: 'Centurión', desc: 'Juega 100 partidas', icon: <Zap className="w-5 h-5" />, color: '#9146FF' },
              ].map((ach) => {
                const unlocked = Boolean(library.stats.achievements[ach.id]);
                return (
                  <div key={ach.id} className={`flex items-center gap-3 p-3 rounded-xl transition-colors ${unlocked ? 'bg-white/[0.06] border border-white/[0.1]' : 'bg-white/[0.03] border border-white/[0.04]'}`}>
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${unlocked ? ach.color : 'bg-white/[0.05]'}`}>{ach.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className={`font-bold text-sm ${unlocked ? 'text-white' : 'text-zinc-500'}`}>{ach.title}</span>
                        {unlocked && <span className="text-[10px] bg-white/[0.1] px-2 py-0.5 rounded text-emerald-400 font-bold">{pickLang(lang, { es: 'Desbloqueado', ca: 'Desbloqueat', en: 'Unlocked' })}</span>}
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">{ach.desc}</p>
                    </div>
                    <div className={`w-4 h-4 rounded-full ${unlocked ? 'bg-emerald-400' : 'bg-white/[0.1]'}`} />
                  </div>
                );
              })}
            </div>
            <div className="mt-6 pt-4 border-t border-white/[0.08] flex justify-between">
              <button
                type="button"
                onClick={() => setShowAchievements(false)}
                className="flex-1 min-h-10 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-sm font-semibold text-white transition-colors"
              >
                {pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. HEADER: Status + Online/AI + XP HUD */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-zinc-300">
          <span className="font-semibold text-white">
            {hubMode === 'online'
              ? participants.length > 0
                ? pickLang(lang, {
                    es: `Sala en directo · ${participants.length} conectado${participants.length === 1 ? '' : 's'}`,
                    ca: `Sala en directe · ${participants.length} connectat${participants.length === 1 ? '' : 's'}`,
                    en: `Live room · ${participants.length} connected`,
                  })
                : pickLang(lang, {
                    es: 'Crea una sala y juega con amigos',
                    ca: 'Crea una sala i juga amb amics',
                    en: 'Create a room and play with friends',
                  })
              : pickLang(lang, {
                  es: 'Modo práctica contra la IA',
                  ca: 'Mode pràctica contra la IA',
                  en: 'Practice mode vs AI',
                })}
          </span>
          <span className="text-[#C2C6D4] tabular-nums">
            · {gameCatalog.length} {pickLang(lang, { es: 'títulos', ca: 'títols', en: 'titles' })}
            {library.favorites.length > 0
              ? ` · ${library.favorites.length} ${pickLang(lang, { es: 'favoritos', ca: 'preferits', en: 'favorites' })}`
              : ''}
          </span>
        </div>

        <div className="flex items-center p-1 rounded-xl bg-[#121218] self-start sm:self-auto shrink-0">
          <button
            type="button"
            aria-pressed={hubMode === 'online'}
            onClick={() => { triggerHaptic('light'); onChangeHubMode('online'); }}
            className={`min-h-10 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all ${
              hubMode === 'online' ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>{pickLang(lang, { es: 'Online', ca: 'Online', en: 'Online' })}</span>
          </button>
          <button
            type="button"
            aria-pressed={hubMode === 'offline'}
            onClick={() => { triggerHaptic('light'); onChangeHubMode('offline'); }}
            className={`min-h-10 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all ${
              hubMode === 'offline' ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Bot className="w-4 h-4 shrink-0" />
            <span>{pickLang(lang, { es: 'Contra IA', ca: 'Contra IA', en: 'Vs AI' })}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAchievements(true)}
          className="flex items-center gap-2 min-h-10 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all"
        >
          <Trophy className="w-4 h-4 text-[#A78BFA]" />
          <span>{pickLang(lang, { es: 'Logros', ca: 'Èxits', en: 'Achievements' })}</span>
        </button>
      </div>

      {/* XP Progression Bar */}
      <GameXpHud lang={lang} library={library} />

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="relative min-w-[180px] flex-1">
          <Search aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={pickLang(lang, { es: 'Buscar juegos', ca: 'Cercar jocs', en: 'Search games' })}
            placeholder={pickLang(lang, { es: 'Buscar juegos', ca: 'Cercar jocs', en: 'Search games' })}
            className="w-full min-h-12 rounded-xl bg-[#121218] pl-12 pr-10 text-sm text-white placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-[#A78BFA]"
          />
          {query && <button type="button" onClick={() => setQuery('')} aria-label={pickLang(lang, { es: 'Borrar búsqueda', ca: 'Esborrar cerca', en: 'Clear search' })} className="absolute right-0 top-0 h-12 w-11 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>}
        </div>
        <button type="button" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly((value) => !value)} className={`min-h-12 px-4 rounded-xl flex items-center gap-2 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A78BFA] ${favoritesOnly ? 'bg-[#9146FF] text-white' : 'bg-[#121218] hover:bg-[#1a1a22] text-zinc-200'}`}>
          <Heart aria-hidden="true" className={`w-4 h-4 ${favoritesOnly ? 'fill-current' : ''}`} />
          {pickLang(lang, { es: 'Favoritos', ca: 'Preferits', en: 'Favorites' })}
        </button>
      </div>

      {/* 2. CATEGORY FILTER TABS */}
      <div className="rtv-scroll-fade-x flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'all', label: pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' }) },
            { id: 'arcade', label: pickLang(lang, { es: '1v1 Arcade', ca: '1v1 Arcade', en: '1v1 Arcade' }) },
            { id: 'party', label: pickLang(lang, { es: 'Cartas & Party', ca: 'Cartes & Party', en: 'Cards & Party' }) },
            { id: 'board', label: pickLang(lang, { es: 'Mesa Clásica', ca: 'Taula Clàssica', en: 'Classic Board' }) },
          ] as const
        ).map((tab) => {
          const active = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => { triggerHaptic('light'); setActiveCategory(tab.id); }}
              className={`min-h-11 px-4 rounded-xl text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors tabular-nums ${
                active ? 'bg-white text-zinc-950' : 'bg-[#121218] hover:bg-[#1a1a22] text-[#C2C6D4]'
              }`}
            >
              {tab.label} ({categoryCounts[tab.id]})
            </button>
          );
        })
      }
      </div>

      {/* 3. EDITORIAL SPOTLIGHT HERO CARD */}
      {showSpotlight && (
        <section className={`group relative rounded-2xl overflow-hidden bg-gradient-to-br ${featuredGame.backdropClass} ${activeLiveGame ? 'ring-1 ring-emerald-400/45' : ''} p-6 sm:p-10 grid grid-cols-1 sm:grid-cols-[1fr_1fr] items-center gap-5 transition-colors rtv-games-spotlight`}>
          <div className="flex flex-col justify-between gap-4 min-w-0">
            <div className="space-y-1.5">
              <p className={`text-xs font-semibold uppercase tracking-wider ${activeLiveGame ? 'text-emerald-400' : 'text-zinc-400'}`}>
                {activeLiveGame ? pickLang(lang, { es: 'Partida activa en sala', ca: 'Partida activa a la sala', en: 'Active match in room' }) : pickLang(lang, { es: 'Destacado del salón', ca: 'Destacat del saló', en: 'Lounge spotlight' })}
              </p>
              <h3 className="font-display font-black text-3xl sm:text-5xl text-white tracking-tight leading-tight">{featuredGame.title}</h3>
              <p className="text-sm sm:text-base text-zinc-300">{featuredGame.meta}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={() => openGame(featuredGame.id)} className="min-h-12 px-6 rounded-xl rtv-cta-primary text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white">
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>{activeLiveGame ? pickLang(lang, { es: 'Entrar a la mesa', ca: 'Entrar a la taula', en: 'Join table' }) : pickLang(lang, { es: 'Jugar ahora', ca: 'Jugar ara', en: 'Play now' })}</span>
              </button>
              {roomId && (
                <button type="button" onClick={(e) => { e.stopPropagation(); void onInviteGame(featuredGame.id); }} className="min-h-12 px-4 rounded-xl bg-white/[0.12] hover:bg-white/[0.2] text-xs font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors">
                  {inviteCopied ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Share2 className="w-4 h-4 shrink-0" />}
                  <span>{inviteCopied ? pickLang(lang, { es: 'Copiado', ca: 'Copiat', en: 'Copied' }) : pickLang(lang, { es: 'Invitar', ca: 'Convidar', en: 'Invite' })}</span>
                </button>
              )}
            </div>
          </div>
          <div className="relative w-full aspect-[21/9] sm:aspect-video rounded-2xl bg-black/25 overflow-hidden shrink-0">
            <GameLogoArtwork gameId={featuredGame.id} className="w-full h-full motion-safe:group-hover:scale-[1.03] transition-transform duration-300" />
          </div>
        </section>
      )}

      {/* 3b. DAILY CHALLENGE */}
      {showSpotlight && dailyChallengeGame && dailyChallengeGame.id !== featuredGame.id && (
        <button type="button" onClick={() => openGame(dailyChallengeGame.id)} className="w-full group flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#1c150c] via-[#13111c] to-[#0e121e] hover:brightness-110 p-4 text-left transition-all cursor-pointer">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0"><Flame aria-hidden="true" className="w-5 h-5 text-amber-300" /></div>
            <div className="min-w-0">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-amber-300">{pickLang(lang, { es: 'Reto del día', ca: 'Repte del dia', en: 'Daily challenge' })}</span>
              <span className="block text-sm sm:text-base font-display font-bold text-white truncate">{dailyChallengeGame.title}</span>
              <span className="block text-xs text-zinc-400 truncate">{dailyChallengeGame.meta}</span>
            </div>
          </div>
          <span className="min-h-11 px-4 rounded-xl bg-white/10 group-hover:bg-amber-400 group-hover:text-black text-xs font-bold text-white inline-flex items-center gap-1.5 shrink-0 transition-colors">
            <Play aria-hidden="true" className="w-3.5 h-3.5 fill-current" />
            <span>{pickLang(lang, { es: 'Aceptar', ca: 'Acceptar', en: 'Play' })}</span>
          </span>
        </button>
      )}

      {/* 3c. RECOMMENDED FOR YOU */}
      {showSpotlight && recommendedGames.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-xl text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#A78BFA]" />
              {pickLang(lang, { es: 'Recomendado para ti', ca: 'Recomanat per a tu', en: 'Recommended for you' })}
            </h3>
            <span className="text-[11px] text-zinc-500 uppercase tracking-wider font-bold">
              {pickLang(lang, { es: 'Según tu historial', ca: 'Segons el teu historial', en: 'Based on your history' })}
            </span>
          </div>
          <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2">
            {recommendedGames.map((game) => {
              const tier = TIER_STYLES[game.tier || 'common'];
              return (
                <button key={game.id} type="button" onClick={() => openGame(game.id)} className="snap-start shrink-0 w-48 rounded-2xl overflow-hidden bg-[#121218] hover:bg-[#191922] text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A78BFA] group">
                  <div className={`aspect-[16/9] relative ${tier.border} ${tier.glow}`}>
                    <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider {tier.badge}">
                      {game.tier?.toUpperCase()}
                    </div>
                    <div className={`bg-gradient-to-br ${game.backdropClass}`}><GameLogoArtwork gameId={game.id} className="w-full h-full motion-safe:group-hover:scale-105 transition-transform duration-300" /></div>
                  </div>
                  <span className="block p-3 text-sm font-bold text-white truncate">{game.title}</span>
                  <span className="block p-3 text-[11px] text-zinc-500 truncate">{game.playersHint}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3d. RECENTLY PLAYED */}
      {showSpotlight && recentGames.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-display font-bold text-xl text-white flex items-center gap-2"><History aria-hidden="true" className="w-5 h-5 text-[#A78BFA]" />{pickLang(lang, { es: 'Abiertos recientemente', ca: 'Oberts recentment', en: 'Recently opened' })}</h3>
          <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2">
            {recentGames.map((game) => (
              <button key={game.id} type="button" onClick={() => openGame(game.id)} className="snap-start shrink-0 w-44 rounded-2xl overflow-hidden bg-[#121218] hover:bg-[#1a1a22] text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A78BFA]">
                <div className={`aspect-video bg-gradient-to-br ${game.backdropClass}`}><GameLogoArtwork gameId={game.id} /></div>
                <span className="block p-3 text-sm font-bold text-white truncate">{game.title}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display font-bold text-xl sm:text-2xl text-white">{pickLang(lang, { es: 'Biblioteca de juegos', ca: 'Biblioteca de jocs', en: 'Game library' })}</h3>
        <span aria-live="polite" className="text-sm text-zinc-400 tabular-nums">{filteredGames.length} / {gameCatalog.length}</span>
      </div>
      {filteredGames.length === 0 && (
        <div className="rounded-2xl bg-[#121218] p-8 text-center text-zinc-300">
          <p>{pickLang(lang, { es: 'No hay juegos para estos filtros.', ca: 'No hi ha jocs per a aquests filtres.', en: 'No games match these filters.' })}</p>
          <button type="button" onClick={() => { setQuery(''); setFavoritesOnly(false); setActiveCategory('all'); }} className="mt-4 min-h-11 px-5 rounded-xl rtv-cta-primary font-bold cursor-pointer">{pickLang(lang, { es: 'Ver todos', ca: 'Veure tots', en: 'Show all' })}</button>
        </div>
      )}

      {/* 4. RESPONSIVE GAME CARDS GRID */}
      <div ref={gridRef} className="rtv-arcade-library grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {filteredGames.map((game) => {
          const live = isLiveGame(game.id);
          const isFav = library.favorites.includes(game.id);
          const tier = TIER_STYLES[game.tier || 'common'];
          return (
            <div key={game.id} className="nc-game-card rtv-motion-game-card group relative min-w-0 flex flex-col rounded-2xl bg-[#121218] hover:bg-[#191922] transition-all duration-300">
              <button type="button" onClick={() => setDetailGameId(game.id)} className="w-full flex-1 rounded-2xl overflow-hidden text-left flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A78BFA] motion-safe:active:scale-[0.98]">
                <div className={`rtv-motion-game-art relative w-full aspect-video bg-gradient-to-br ${game.backdropClass} overflow-hidden ${tier.border} ${tier.glow}`}>
                  {game.tier && game.tier !== 'common' && (
                    <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider {tier.badge} shadow-md">
                      {game.tier.toUpperCase()}
                    </div>
                  )}
                  <GameLogoArtwork gameId={game.id} className="rtv-motion-game-image w-full h-full motion-safe:group-hover:scale-105 transition-transform duration-500" />
                  <span aria-hidden="true" className="rtv-motion-glow"/>
                  {live && (
                    <span className="absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded-md bg-emerald-400 text-zinc-950 text-xs font-black uppercase tracking-wider shadow-md animate-pulse">
                      {pickLang(lang, { es: 'En sala', ca: 'En sala', en: 'Live' })}
                    </span>
                  )}
                </div>
                <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-1.5 w-full min-w-0">
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <h3 className="font-display font-bold text-sm sm:text-base text-white tracking-tight leading-snug break-words group-hover:text-[#C2C6D4] transition-colors">
                      {game.title}
                    </h3>
                    <ChevronRight className="w-4 h-4 text-[#C2C6D4] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0 mt-0.5" />
                  </div>
                  <p className="text-[13px] text-[#C2C6D4] leading-snug break-words tabular-nums">{game.meta}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[12px] font-semibold text-[var(--brand-glow)]">{game.playersHint}</span>
                    {game.tags && game.tags.length > 0 && (
                      <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">{game.tags.slice(0, 2).join(' · ')}</span>
                    )}
                  </div>
                </div>
              </button>
              <button type="button" aria-pressed={isFav} aria-label={`${pickLang(lang, { es: 'Favorito', ca: 'Preferit', en: 'Favorite' })}: ${game.title}`} onClick={() => { triggerHaptic('light'); setLibrary((previous) => toggleGameFavoriteEnhanced(previous, game.id)); }} className={`absolute top-2 right-2 w-11 h-11 flex items-center justify-center rounded-xl transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A78BFA] ${isFav ? 'bg-[#9146FF] text-white opacity-100' : 'bg-black/60 backdrop-blur-sm text-white/85 hover:bg-[#9146FF] hover:text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}>
                <Heart aria-hidden="true" className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
              </button>
            </div>
          );
        })}
      </div>
      <ArcadeGameDetails lang={lang} game={detailGame} online={hubMode === 'online'} live={detailGame ? isLiveGame(detailGame.id) : false} favorite={detailGame ? library.favorites.includes(detailGame.id) : false} canInvite={Boolean(roomId)} onClose={() => setDetailGameId(null)} onPlay={() => { if (detailGame) { setDetailGameId(null); openGame(detailGame.id); } }} onFavorite={() => { if (detailGame) setLibrary(previous => toggleGameFavoriteEnhanced(previous, detailGame.id)); }} onInvite={() => { if (detailGame) void onInviteGame(detailGame.id); }}/>
    </div>
  );
};
