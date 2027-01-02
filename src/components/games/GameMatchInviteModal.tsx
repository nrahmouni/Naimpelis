import React, { useRef } from 'react';
import { ArrowRight, Gamepad2, X } from 'lucide-react';
import type { RoomGameInvite, RoomGameInviteType } from '../../shared/protocol';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';

interface GameInviteMeta {
  emoji: string;
  accent: string;
  title: { es: string; ca: string; en: string };
  subtitle: { es: string; ca: string; en: string };
}

const GAME_INVITE_META: Record<RoomGameInviteType, GameInviteMeta> = {
  pool: {
    emoji: '🎱',
    accent: '#10B981',
    title: { es: 'Billar Bola 8', ca: 'Billar Bola 8', en: '8-Ball Pool' },
    subtitle: {
      es: 'Duelo 1v1 en mesa de billar en directo',
      ca: 'Duel 1v1 en taula de billar en directe',
      en: 'Live 1v1 8-ball pool match',
    },
  },
  chapas: {
    emoji: '⚽',
    accent: '#22C55E',
    title: { es: 'Fútbol Chapas', ca: 'Futbol Xapes', en: 'Soccer Caps' },
    subtitle: {
      es: 'Estadio 1v1 / 2v2 · Primero a 3 goles',
      ca: 'Estadi 1v1 / 2v2 · Primer a 3 gols',
      en: '1v1 / 2v2 Stadium · First to 3 goals',
    },
  },
  headsoccer: {
    emoji: '🥅',
    accent: '#38BDF8',
    title: { es: 'Fútbol Cabezones', ca: 'Futbol Capgrossos', en: 'Head Soccer' },
    subtitle: {
      es: 'Estadio arcade 1v1 · 60s de acción',
      ca: 'Estadi arcade 1v1 · 60s d’acció',
      en: '1v1 arcade stadium · 60s action',
    },
  },
  poker: {
    emoji: '♠️',
    accent: '#A855F7',
    title: { es: 'Póker Texas Hold’em', ca: 'Pòquer Texas Hold’em', en: 'Texas Hold’em Poker' },
    subtitle: {
      es: 'Mesa No-Limit con ciegas y botes en sala',
      ca: 'Taula No-Limit amb cegues i pots en sala',
      en: 'No-Limit table with blinds & pots',
    },
  },
  blackjack: {
    emoji: '🃏',
    accent: '#10B981',
    title: { es: 'Blackjack 21', ca: 'Blackjack 21', en: 'Blackjack 21' },
    subtitle: {
      es: 'Mesa de casino contra el crupier · Paga 3:2',
      ca: 'Taula de casino contra el crupier · Paga 3:2',
      en: 'Casino table vs Dealer · Pays 3:2',
    },
  },
  parchis: {
    emoji: '🎲',
    accent: '#F59E0B',
    title: { es: 'Parchís Español', ca: 'Parxís Espanyol', en: 'Spanish Parchís' },
    subtitle: {
      es: 'Elige tu color y juega en el tablero oficial',
      ca: 'Tria el teu color i juga al tauler oficial',
      en: 'Pick your color on the official board',
    },
  },
  uno: {
    emoji: '🃏',
    accent: '#EF4444',
    title: { es: 'UNO Oficial', ca: 'UNO Oficial', en: 'Official UNO' },
    subtitle: {
      es: 'Baraja clásica de 108 cartas con tu sala',
      ca: 'Baralla clàssica de 108 cartes amb la sala',
      en: 'Classic 108-card match with your room',
    },
  },
  pinturillo: {
    emoji: '🎨',
    accent: '#EC4899',
    title: { es: 'Pinturillo', ca: 'Pinturillo', en: 'Draw & Guess' },
    subtitle: {
      es: 'Dibuja y adivina palabras en tiempo real',
      ca: 'Dibuixa i endevina paraules en temps real',
      en: 'Draw and guess words live together',
    },
  },
  chess: {
    emoji: '♟️',
    accent: '#8B5CF6',
    title: { es: 'Ajedrez FIDE', ca: 'Escacs FIDE', en: 'FIDE Chess' },
    subtitle: {
      es: 'Partida 1v1 con reglas oficiales y reloj',
      ca: 'Partida 1v1 amb regles oficials i rellotge',
      en: 'Official 1v1 chess match with optional clock',
    },
  },
  checkers: {
    emoji: '🔴',
    accent: '#F43F5E',
    title: { es: 'Damas Españolas', ca: 'Dames Espanyoles', en: 'Spanish Checkers' },
    subtitle: {
      es: 'Tablero 8×8 clásico con vuelo largo',
      ca: 'Tauler 8×8 clàssic amb vol llarg',
      en: 'Classic 8×8 board with flying kings',
    },
  },
  connect4: {
    emoji: '🟡',
    accent: '#EAB308',
    title: { es: 'Conecta 4', ca: 'Connecta 4', en: 'Connect 4' },
    subtitle: {
      es: 'Duelo rápido de estrategia vertical',
      ca: 'Duel ràpid d’estratègia vertical',
      en: 'Fast vertical strategy duel',
    },
  },
  penalty: {
    emoji: '⚽',
    accent: '#22C55E',
    title: { es: 'Penaltis Mundial Pro', ca: 'Penals Mundial Pro', en: 'World Cup Penalties' },
    subtitle: {
      es: 'Tanda de penaltis 3D con efecto y paradas',
      ca: 'Tanda de penals 3D amb efecte i aturades',
      en: '3D shootout with curve & keeper dives',
    },
  },
  racing3d: {
    emoji: '🏎️',
    accent: '#7C3AED',
    title: { es: 'Nitro GP 3D', ca: 'Nitro GP 3D', en: 'Nitro GP 3D' },
    subtitle: {
      es: 'Carreras 3D sincronizadas con volante móvil',
      ca: 'Curses 3D sincronitzades amb volant mòbil',
      en: '3D racing synced with phone gyroscope wheel',
    },
  },
  pingpong: {
    emoji: '🏓',
    accent: '#F43F5E',
    title: { es: 'Ping Pong Pro 2P', ca: 'Ping Pong Pro 2P', en: 'Ping Pong Pro 2P' },
    subtitle: {
      es: 'Duelo con 1 o 2 móviles como raqueta real',
      ca: 'Duel amb 1 o 2 mòbils com a raqueta real',
      en: '1P or 2P table tennis duel with phone racket',
    },
  },
  soccerpong: {
    emoji: '⚽',
    accent: '#22C55E',
    title: { es: 'Fútbol Pong 3D', ca: 'Futbol Pong 3D', en: 'Soccer Pong 3D' },
    subtitle: {
      es: 'Estadio 3D · Duelo 1P/2P con móvil o mando',
      ca: 'Estadi 3D · Duel 1P/2P amb mòbil o comandament',
      en: '3D stadium · 1P/2P duel with phone or remote',
    },
  },
  motiontv: {
    emoji: '📷',
    accent: '#22D3EE',
    title: { es: 'Motion Arena AR · Cámara HD', ca: 'Motion Arena AR · Càmera HD', en: 'Motion Arena AR · HD Camera' },
    subtitle: {
      es: '5 juegos AR en vivo con la cámara HD de tu móvil: corta fruta, dibuja y juega con cara y manos',
      ca: '5 jocs AR en directe amb la càmera HD del mòbil: talla fruita, dibuixa i juga amb mans i cara',
      en: '5 live HD mobile camera AR games: slice fruit, draw in mid-air, and play with hands & face',
    },
  },
  auraar: {
    emoji: '✨',
    accent: '#00F2FE',
    title: { es: 'AURA AR 3.0 PRO · Manos IA', ca: 'AURA AR 3.0 PRO · Mans IA', en: 'AURA AR 3.0 PRO · Hand AI' },
    subtitle: {
      es: '7 modos AR interactivos: Pintura Mandala, Cyber Slice, Neon Targets 60s, Magia, Gravedad 0 y Portales',
      ca: '7 modes AR interactius: Pintura Mandala, Cyber Slice, Neon Targets 60s, Màgia, Gravetat 0 i Portals',
      en: '7 interactive AR modes: Mandala Paint, Cyber Slice, Neon Targets 60s, Magic, Zero-G & Portals',
    },
  },
  gyrohockey: {
    emoji: '🏒',
    accent: '#22D3EE',
    title: { es: 'Neon Air Hockey Gyro', ca: 'Neon Air Hockey Gyro', en: 'Neon Air Hockey Gyro' },
    subtitle: {
      es: 'Duelo de hockey neon con giroscopio móvil',
      ca: 'Duel d’hoquei neó amb giroscopi mòbil',
      en: 'Neon air hockey controlled with mobile gyro',
    },
  },
  gyrospace: {
    emoji: '🚀',
    accent: '#A855F7',
    title: { es: 'Galaxia Interceptor Gyro', ca: 'Galàxia Interceptor Gyro', en: 'Galaxy Interceptor Gyro' },
    subtitle: {
      es: 'Nave espacial controlada inclinando tu smartphone',
      ca: 'Nau espacial controlada inclinant el teu mòbil',
      en: 'Starfighter steered with phone gyroscope tilt',
    },
  },
  gyrobowling: {
    emoji: '🎳',
    accent: '#F59E0B',
    title: { es: 'Bolos Pro 3D Gyro', ca: 'Bitlles Pro 3D Gyro', en: 'Pro 3D Gyro Bowling' },
    subtitle: {
      es: 'Lanza con giroscopio móvil y logra strikes en pista 3D',
      ca: 'Llança amb giroscopi mòbil i aconsegueix strikes',
      en: 'Throw with mobile gyro swing and bowl strikes',
    },
  },
  gyrotennis: {
    emoji: '🎾',
    accent: '#84CC16',
    title: { es: 'Tenis Slam Pro 2P', ca: 'Tennis Slam Pro 2P', en: 'Tennis Slam Pro 2P' },
    subtitle: {
      es: 'Agita tu móvil como raqueta para golpear con efecto',
      ca: 'Agita el teu mòbil com una raqueta per colpejar',
      en: 'Swing your phone like a racket in 1P or 2P duel',
    },
  },
  gyrolab: {
    emoji: '🧿',
    accent: '#06B6D4',
    title: { es: 'Laberinto Esfera 3D', ca: 'Laberint Esfera 3D', en: 'Sphere Labyrinth 3D' },
    subtitle: {
      es: 'Inclina el tablero de madera para recoger estrellas',
      ca: 'Inclina el tauler de fusta per recollir estrelles',
      en: 'Tilt the wooden board to collect stars before time runs out',
    },
  },
  bomberman: {
    emoji: '💣',
    accent: '#F97316',
    title: { es: 'Bomberman Party Arena', ca: 'Bomberman Party Arena', en: 'Bomberman Party Arena' },
    subtitle: { es: 'Explosiones arcade y mejoras contra 3 bots', ca: 'Explosions arcade i millores contra 3 bots', en: 'Arcade bomb arena against 3 bots' },
  },
  pacman: {
    emoji: '🟡',
    accent: '#FACC15',
    title: { es: 'Pac-Man Arcade HD', ca: 'Pac-Man Arcade HD', en: 'Pac-Man Arcade HD' },
    subtitle: { es: 'Laberinto clásico con fantasmas y bolas gigantes', ca: 'Laberint clàssic amb fantasmes', en: 'Classic maze chase with ghosts' },
  },
  tetris: {
    emoji: '🧱',
    accent: '#A855F7',
    title: { es: 'Tetris Sprint TV', ca: 'Tetris Sprint TV', en: 'Tetris Sprint TV' },
    subtitle: { es: 'Encaja tetrominós y completa líneas a toda velocidad', ca: 'Encaixa tetrominós i completa línies', en: 'Fast tetromino stacking & line clears' },
  },
  hextris: {
    emoji: '⬡',
    accent: '#EC4899',
    title: { es: 'Hextris Neon TV', ca: 'Hextris Neon TV', en: 'Hextris Neon TV' },
    subtitle: { es: 'Gira el hexágono y combina 3 o más colores', ca: 'Gira l’hexàgon i combina 3 o més colors', en: 'Rotate the hexagon and match 3+ colors' },
  },
  game2048: {
    emoji: '🔢',
    accent: '#F59E0B',
    title: { es: '2048 TV Edition', ca: '2048 TV Edition', en: '2048 TV Edition' },
    subtitle: { es: 'Desliza fichas numéricas hasta conseguir el 2048', ca: 'Llisca fitxes fins aconseguir el 2048', en: 'Slide and merge tiles to reach 2048' },
  },
  flappy: {
    emoji: '🐦',
    accent: '#38BDF8',
    title: { es: 'Clumsy Bird TV', ca: 'Clumsy Bird TV', en: 'Clumsy Bird TV' },
    subtitle: { es: 'Supera tuberías con un solo botón', ca: 'Supera canonades amb un sol botó', en: 'One-button pipe flying challenge' },
  },
  hexgl: {
    emoji: '🛸',
    accent: '#22D3EE',
    title: { es: 'HexGL Hover 3D', ca: 'HexGL Hover 3D', en: 'HexGL Hover 3D' },
    subtitle: { es: 'Carrera futurista con turbo y escudos en circuito neon', ca: 'Cursa futurista amb turbo i escuts', en: 'Futuristic hovercraft speedway racer' },
  },
  arkanoid: {
    emoji: '🧱',
    accent: '#3B82F6',
    title: { es: 'BrickIt Arkanoid Neon', ca: 'BrickIt Arkanoid Neon', en: 'BrickIt Arkanoid Neon' },
    subtitle: { es: 'Destruye ladrillos con multibola, pala ancha y láser', ca: 'Destrueix maons amb multibola i làser', en: 'Break neon bricks with multiball & laser' },
  },
  invaders: {
    emoji: '👾',
    accent: '#22C55E',
    title: { es: 'Space Invaders Retro', ca: 'Space Invaders Retro', en: 'Space Invaders Retro' },
    subtitle: { es: 'Defiende la galaxia frente a oleadas alienígenas', ca: 'Defensa la galàxia d’onades alienígenes', en: 'Defend Earth against alien waves' },
  },
  tvtrivia: {
    emoji: '🧠',
    accent: '#8B5CF6',
    title: { es: 'Riffan TV Quiz Show', ca: 'Riffan TV Quiz Show', en: 'Riffan TV Quiz Show' },
    subtitle: { es: 'Concurso en español de 1 a 4 jugadores en el sofá', ca: 'Concurs d’1 a 4 jugadors al sofà', en: 'Spanish TV quiz show for 1–4 couch players' },
  },
  sms3d: {
    emoji: '💥',
    accent: '#F43F5E',
    title: { es: 'SmashSphere 3D', ca: 'SmashSphere 3D', en: 'SmashSphere 3D' },
    subtitle: { es: 'Bola de demolición 3D · Destruye bloques y suma puntos', ca: 'Bola de demolició 3D · Destrueix blocs i suma punts', en: '3D demolition ball · Smash blocks & score points' },
  },
};

interface GameMatchInviteModalProps {
  invite: RoomGameInvite | null;
  lang: AppLanguage;
  onAccept: (invite: RoomGameInvite) => void;
  onDismiss: () => void;
}

export const GameMatchInviteModal: React.FC<GameMatchInviteModalProps> = ({
  invite,
  lang,
  onAccept,
  onDismiss,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(Boolean(invite), onDismiss, dialogRef);
  useBackInterceptor(Boolean(invite), 'game-match-invite-modal', onDismiss, {
    priority: 18,
  });

  if (!invite) return null;

  const meta = GAME_INVITE_META[invite.gameType] || GAME_INVITE_META.parchis;
  const gameTitle = pickLang(lang, meta.title);
  const gameSubtitle = pickLang(lang, meta.subtitle);

  return (
    <div
      className="fixed inset-0 z-[210] flex items-center justify-center p-4 bg-black/70 animate-fade-in"
      role="presentation"
      onClick={onDismiss}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-invite-heading"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl nc-specular-surface bg-[#18181F]/95 border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.85)] p-5 sm:p-6 space-y-5 animate-sheet-up relative overflow-hidden"
      >
        {/* Subtle ambient accent glow */}
        <div
          className="pointer-events-none absolute -top-20 -right-16 w-48 h-48 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: meta.accent }}
          aria-hidden="true"
        />

        {/* Header: Inviter + Close */}
        <div className="flex items-start justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-white/[0.08] border border-white/15 flex items-center justify-center text-xl shrink-0">
              {invite.inviterAvatar || '🎮'}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-zinc-400 truncate">
                {pickLang(lang, { es: 'Anfitrión', ca: 'Amfitrió', en: 'Host' })} · {invite.roomName}
              </p>
              <h2
                id="game-invite-heading"
                className="text-base sm:text-lg font-extrabold text-white leading-tight truncate"
              >
                {pickLang(lang, {
                  es: `${invite.inviterName} te invita a jugar`,
                  ca: `${invite.inviterName} et convida a jugar`,
                  en: `${invite.inviterName} invited you to play`,
                })}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onDismiss();
            }}
            aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
            className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected Game Showcase */}
        <div className="rounded-lg bg-white/[0.04] border border-white/[0.1] p-4 flex items-center gap-3.5 relative z-10">
          <div
            className="w-13 h-13 rounded-lg border flex items-center justify-center text-3xl shrink-0 shadow-inner"
            style={{
              backgroundColor: `${meta.accent}22`,
              borderColor: `${meta.accent}55`,
            }}
          >
            {meta.emoji}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#DFCCFF]">
              <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {pickLang(lang, {
                  es: 'Partida lista',
                  ca: 'Partida llesta',
                  en: 'Match Ready',
                })}
              </span>
            </div>
            <p className="text-base font-black text-white truncate mt-0.5">{gameTitle}</p>
            <p className="text-xs text-zinc-400 leading-snug mt-0.5">{gameSubtitle}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 relative z-10">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onDismiss();
            }}
            className="min-h-[44px] sm:flex-1 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs sm:text-sm font-bold text-zinc-200 flex items-center justify-center whitespace-nowrap cursor-pointer active:scale-95 transition-all"
          >
            {pickLang(lang, { es: 'Ahora no', ca: 'Ara no', en: 'Not now' })}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              onAccept(invite);
            }}
            className="min-h-[44px] sm:flex-[1.35] px-5 rounded-lg bg-gradient-to-b from-[#9E5CFF] to-[#772CE8] hover:from-[#AA70FF] hover:to-[#8438F5] text-xs sm:text-sm font-black text-white flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-95 transition-all shadow-[0_10px_28px_rgba(145,70,255,0.42),inset_0_1px_0_rgba(255,255,255,0.28)]"
          >
            <span>
              {pickLang(lang, {
                es: 'Ir al juego',
                ca: 'Anar al joc',
                en: 'Join Game',
              })}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
};
