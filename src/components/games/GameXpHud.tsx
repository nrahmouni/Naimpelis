import React from 'react';
import { Trophy, Zap, Flame, Activity, Crown } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import type { EnhancedGameLibrary } from './gameLibraryEnhanced';
import { getLevelFromXp } from './gameLibraryEnhanced';

interface GameXpHudProps {
  lang: AppLanguage;
  library: EnhancedGameLibrary;
  className?: string;
}

export const GameXpHud: React.FC<GameXpHudProps> = ({
  lang,
  library,
  className,
}) => {
  const level = getLevelFromXp(library.xp.total);
  const progress = Math.min(100, Math.floor((library.xp.current / Math.max(library.xp.next, 1)) * 100));
  const { totalGames, totalWins, achievements, totalXp } = (() => {
    const totalGames = Object.values(library.stats.playCount).reduce((a, b) => a + b, 0);
    const totalWins = Object.values(library.stats.wins).reduce((a, b) => a + b, 0);
    return { totalGames, totalWins, achievements: Object.entries(library.stats.achievements).length, totalXp: library.xp.total };
  })();

  return (
    <div
      className={[
        'flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between gap-4',
        className,
      ].filter(Boolean).join(' ')}
    >
      {/* Level badge */}
      <div className="flex items-center gap-2.5 rounded-lg bg-white/[0.06] border border-white/[0.1] px-3 py-2 text-left">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: level.color, boxShadow: `0 0 16px ${level.color}40` }}>
          <Trophy className="w-4 h-4 text-white" />
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            {pickLang(lang, { es: 'Nivel', ca: 'Nivell', en: 'Level' })}
          </span>
          <div className="flex items-baseline gap-1">
            <span className="font-black text-sm text-white">{level.number}</span>
            <span className="text-xs text-[#C2C6D4]">{level.title}</span>
          </div>
        </div>
      </div>

      {/* XP bar */}
      <div className="flex-1 h-3 rounded-full bg-white/[0.08] border border-white/[0.1] overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#9146ff] to-[#f43f5e] transition-all duration-700 ease-out shadow-[0_0_12px_rgba(145,70,255,0.45)]"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono tabular-nums">
        <span>{library.xp.current} / {library.xp.next} XP</span>
        <span>{progress}%</span>
      </div>

      {/* Quick stats */}
      <div className="flex items-center gap-3 sm:gap-4">
        <div className="flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-[#22d3ee]" />
          <span className="text-xs font-semibold text-white">{totalGames}</span>
          <span className="text-[10px] text-zinc-500">{pickLang(lang, { es: 'partidas', ca: 'partides', en: 'games' })}</span>
        </div>
        <div className="flex items-center gap-2">
          <Flame className="w-3.5 h-3.5 text-[#f43f5e]" />
          <span className="text-xs font-semibold text-white">{totalWins}</span>
          <span className="text-[10px] text-zinc-500">{pickLang(lang, { es: 'victorias', ca: 'victòries', en: 'wins' })}</span>
        </div>
        <div className="flex items-center gap-2">
          <Crown className="w-3.5 h-3.5 text-[#a855f7]" />
          <span className="text-xs font-semibold text-white">{achievements}</span>
          <span className="text-[10px] text-zinc-500">{pickLang(lang, { es: 'logros', ca: 'èxits', en: 'achievements' })}</span>
        </div>
      </div>
    </div>
  );
};
