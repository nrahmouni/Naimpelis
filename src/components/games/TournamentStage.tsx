import React, { useCallback, useMemo, useState } from 'react';
import { Trophy, Crown, Flame, Users, Zap, Activity, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface TournamentPlayer {
  id: string;
  name: string;
  avatar: string;
  seed: number;
  score: number;
  wins: number;
  eliminated: boolean;
}

interface TournamentMatch {
  id: string;
  round: number;
  position: number;
  player1: string | null;
  player2: string | null;
  winner: string | null;
  score1: number;
  score2: number;
  completed: boolean;
}

interface TournamentStageProps {
  lang: AppLanguage;
  gameId: string;
  onClose: () => void;
  players: TournamentPlayer[];
}

export const TournamentStage: React.FC<TournamentStageProps> = ({
  lang,
  gameId,
  onClose,
  players: initialPlayers,
}) => {
  const [round, setRound] = useState(0);
  const [matches, setMatches] = useState<TournamentMatch[]>([]);
  const [champion, setChampion] = useState<string | null>(null);

  const sortedPlayers = useMemo(() => {
    return [...initialPlayers].sort((a, b) => a.seed - b.seed);
  }, [initialPlayers]);

  const totalRounds = useMemo(() => {
    let r = 0;
    let n = sortedPlayers.length;
    while (n > 1) { n = Math.ceil(n / 2); r++; }
    return r;
  }, [sortedPlayers.length]);

  const initializeTournament = useCallback(() => {
    const players = sortedPlayers;
    const n = players.length;
    // Next power of 2 for bracket
    let bracketSize = 1;
    while (bracketSize < n) bracketSize *= 2;

    const m: TournamentMatch[] = [];
    let matchId = 0;

    // Round 1 matches
    const round1: TournamentMatch[] = [];
    for (let i = 0; i < bracketSize; i += 2) {
      const p1 = i < n ? players[i].id : null;
      const p2 = i + 1 < n ? players[i + 1].id : null;
      round1.push({
        id: `m${matchId++}`,
        round: 1,
        position: i / 2,
        player1: p1,
        player2: p2,
        winner: p2 === null ? p1 : null,
        score1: 0,
        score2: 0,
        completed: p2 === null,
      });
    }
    m.push(...round1);

    // Subsequent rounds (placeholder matches)
    let currentSize = bracketSize / 2;
    let roundNum = 2;
    while (currentSize >= 1) {
      for (let i = 0; i < currentSize; i++) {
        m.push({
          id: `m${matchId++}`,
          round: roundNum,
          position: i,
          player1: null,
          player2: null,
          winner: null,
          score1: 0,
          score2: 0,
          completed: false,
        });
      }
      currentSize /= 2;
      roundNum++;
    }

    setMatches(m);
    setRound(1);
  }, [sortedPlayers]);

  React.useEffect(() => {
    initializeTournament();
  }, [initializeTournament]);

  const currentRoundMatches = matches.filter((m) => m.round === round);
  const completedRounds = matches.filter((m) => m.completed).length;

  const advanceRound = () => {
    if (round < totalRounds) {
      setRound(round + 1);
      triggerHaptic('light');
    }
  };

  const handleMatchResult = (matchId: string, p1Score: number, p2Score: number) => {
    const match = matches.find((m) => m.id === matchId);
    if (!match || match.completed) return;

    const winner = p1Score > p2Score ? match.player1 : match.player2;
    const updated = matches.map((m) => {
      if (m.id === matchId) {
        return {
          ...m,
          score1: p1Score,
          score2: p2Score,
          winner,
          completed: true,
        };
      }
      return m;
    });
    setMatches(updated);

    // Update player wins
    if (winner) {
      const nextRound = round + 1;
      const nextMatches = updated.filter((m) => m.round === nextRound);
      // Find which slot this winner fills
      const slot = Math.floor(match.position / 2);
      const targetMatch = nextMatches.find((m) => m.position === slot);
      if (targetMatch) {
        const isPlayer1 = match.position % 2 === 0;
        const final = {
          ...updated,
        }.map((m) => {
          if (m.id === targetMatch.id) {
            return {
              ...m,
              [isPlayer1 ? 'player1' : 'player2']: winner,
            };
          }
          return m;
        });
        setMatches(final);
      }

      // Check if tournament is over
      if (round === totalRounds) {
        setChampion(winner);
        triggerHaptic('warning');
      }
    }
    triggerHaptic('light');
  };

  const t = (key: string) => pickLang(lang, {
    es: key,
    ca: key,
    en: key,
  });

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-[#05050a] rounded-2xl border border-white/[0.08] overflow-hidden">
      {/* Tournament Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0a0a12]/60 backdrop-blur-sm border-b border-white/[0.06] z-10">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-[#A78BFA]" />
          <span className="font-display font-bold text-sm text-white">
            {pickLang(lang, { es: 'Torneo', ca: 'Tornej', en: 'Tournament' })}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
          <span className="flex items-center gap-1">
            <Users className="w-3 h-3" />
            <span>{sortedPlayers.length}</span>
          </span>
          <span className="w-px h-3 bg-white/[0.12] mx-1" />
          <span className="flex items-center gap-1">
            <Zap className="w-3 h-3" />
            <span>{pickLang(lang, { es: 'Ronda', ca: 'Ronda', en: 'Round' })} {round} / {totalRounds}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-300 hover:text-white cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Champion Banner */}
      {champion && (
        <div className="px-4 py-3 bg-gradient-to-r from-[#9146ff]/20 to-[#f43f5e]/20 border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <Crown className="w-4 h-4 text-[#f43f5e]" />
            <span className="font-bold text-white">
              {pickLang(lang, { es: 'Campeón', ca: 'Campió', en: 'Champion' })}:
            </span>
            <span className="text-[#A78BFA]">
              {sortedPlayers.find((p) => p.id === champion)?.name || champion}
            </span>
            <span className="ml-auto text-xs text-zinc-400">
              {pickLang(lang, { es: '¡Torneo completado!', ca: 'Tornej completat!', en: 'Tournament complete!' })}
            </span>
          </div>
        </div>
      )}

      {/* Bracket Visualization */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden px-4 py-4">
        <div className="min-w-max flex gap-8">
          {Array.from({ length: totalRounds }, (_, rIdx) => {
            const rNum = rIdx + 1;
            const roundMatches = matches.filter((m) => m.round === rNum);
            const isCurrent = rNum === round;
            return (
              <div key={rNum} className="flex flex-col items-center gap-3">
                <div className="w-full mb-2">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${isCurrent ? 'text-[#A78BFA]' : 'text-zinc-500'}`}>
                    {pickLang(lang, { es: `Ronda ${rNum}`, ca: `Ronda ${rNum}`, en: `Round ${rNum}` })}
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  {roundMatches.map((match) => (
                    <div
                      key={match.id}
                      className={`w-64 flex flex-col gap-1.5 ${match.completed ? 'opacity-100' : 'opacity-60'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0 pr-2">
                          <span className={`block text-xs truncate ${match.player1 ? 'text-zinc-200' : 'text-zinc-600'}`}>
                            {match.player1 ? sortedPlayers.find((p) => p.id === match.player1)?.name || match.player1 : pickLang(lang, { es: 'Vacante', ca: 'Vacant', en: 'Bye' })}
                          </span>
                          <span className="text-[10px] text-zinc-500 tabular-nums">{match.score1}</span>
                        </div>
                        <div className="text-[10px] font-bold">
                          {match.completed ? `${match.score1}-${match.score2}` : 'vs'}
                        </div>
                        <div className="flex-1 min-w-0 pl-2 text-right">
                          <span className={`block text-xs truncate text-right ${match.player2 ? 'text-zinc-200' : 'text-zinc-600'}`}>
                            {match.player2 ? sortedPlayers.find((p) => p.id === match.player2)?.name || match.player2 : pickLang(lang, { es: 'Vacante', ca: 'Vacant', en: 'Bye' })}
                          </span>
                          <span className="text-[10px] text-zinc-500 tabular-nums">{match.score2}</span>
                        </div>
                      </div>
                      {!match.completed && match.player1 && match.player2 && (
                        <div className="flex gap-1 mt-1">
                          <button
                            type="button"
                            onClick={() => handleMatchResult(match.id, match.score1 + 1, match.score2)}
                            className="flex-1 min-h-8 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-semibold text-white transition-colors"
                          >
                            <span className="text-[#22d3ee]">{sortedPlayers.find((p) => p.id === match.player1)?.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMatchResult(match.id, match.score1, match.score2 + 1)}
                            className="flex-1 min-h-8 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-semibold text-white transition-colors"
                          >
                            <span className="text-[#f43f5e]">{sortedPlayers.find((p) => p.id === match.player2)?.name}</span>
                          </button>
                        </div>
                      )}
                      {match.completed && match.winner && (
                        <div className="flex justify-center mt-1">
                          <span className="text-[10px] text-emerald-400 font-bold">
                            {pickLang(lang, { es: 'Gana', ca: 'Guanya', en: 'Wins' })}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {rNum < totalRounds && (
                  <div className="w-px h-full bg-white/[0.05] self-start mt-4" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Controls */}
      {!champion && round < totalRounds && (
        <div className="px-4 py-3 border-t border-white/[0.06] bg-[#0a0a12]/40">
          <button
            type="button"
            onClick={advanceRound}
            disabled={round === totalRounds}
            className="w-full min-h-11 px-4 rounded-xl rtv-cta-primary text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            <Flame className="w-4 h-4" />
            <span>
              {round < totalRounds
                ? pickLang(lang, { es: 'Avanzar ronda', ca: 'Avançar ronda', en: 'Advance round' })
                : pickLang(lang, { es: 'Finalizar', ca: 'Finalitzar', en: 'Finish' })}
            </span>
          </button>
        </div>
      )}

      {champion && (
        <div className="px-4 py-3 border-t border-white/[0.06] bg-[#0a0a12]/40">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-11 px-4 rounded-xl bg-[#9146ff] hover:bg-[#a78bfa] border border-transparent text-white font-bold text-sm shadow-[0_10px_24px_rgba(145,70,255,0.35)] transition-all"
          >
            <Activity className="w-4 h-4 mr-2" />
            {pickLang(lang, { es: 'Cerrar torneo', ca: 'Tancar torneig', en: 'Close tournament' })}
          </button>
        </div>
      )}
    </div>
  );
};

export type { TournamentPlayer, TournamentMatch };
