import React, { memo, useMemo, useState } from 'react';
import type { LabLevel, ReactLabPersistedState } from '../../../../shared/reactLabMerge';
import { AcademyButton } from '../../components/ui';
import type { ChallengeScenario } from '../../types';
import { LEVEL_FILTER_OPTIONS, LEVEL_LABELS } from './workspaceShared';

interface ChallengeSelectorDrawerProps {
  challenges: ChallengeScenario[];
  activeChallengeId: string;
  challengeProgress: ReactLabPersistedState['challengeProgress'];
  onSelectChallenge: (challengeId: string) => void;
  onClose: () => void;
  onOpenCommandPalette?: () => void;
}

export const ChallengeSelectorDrawer: React.FC<ChallengeSelectorDrawerProps> = memo(
  ({
    challenges,
    activeChallengeId,
    challengeProgress,
    onSelectChallenge,
    onClose,
    onOpenCommandPalette,
  }) => {
    const [levelFilter, setLevelFilter] = useState<'all' | LabLevel>('all');
    const [searchQuery, setSearchQuery] = useState<string>('');

    const filteredChallenges = useMemo(() => {
      const normalized = searchQuery.trim().toLowerCase();
      return challenges.filter((c) => {
        if (levelFilter !== 'all' && c.level !== levelFilter) return false;
        if (!normalized) return true;
        return (
          c.title.toLowerCase().includes(normalized) ||
          c.summary.toLowerCase().includes(normalized) ||
          String(c.number).includes(normalized)
        );
      });
    }, [challenges, levelFilter, searchQuery]);

    return (
      <div className="rl-border-t mt-3 pt-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {LEVEL_FILTER_OPTIONS.map((lvl) => {
              const active = levelFilter === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLevelFilter(lvl)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                    active ? 'rl-pill-btn-active' : 'rl-pill-btn'
                  }`}
                >
                  {LEVEL_LABELS[lvl]}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar reto por nombre o #..."
              className="rl-input rounded-lg px-3 py-1.5 text-xs w-56"
            />
            {onOpenCommandPalette && (
              <AcademyButton variant="ghost" size="sm" onClick={onOpenCommandPalette}>
                ⌘K
              </AcademyButton>
            )}
          </div>
        </div>

        <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          {filteredChallenges.map((c) => {
            const solved = Boolean(challengeProgress[c.id]?.passed);
            const active = c.id === activeChallengeId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelectChallenge(c.id);
                  onClose();
                }}
                className={`rounded-lg border p-2.5 text-left transition-colors ${
                  active ? 'rl-interactive-tile-active' : 'rl-interactive-tile'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="rl-text-secondary">
                    #{String(c.number).padStart(2, '0')} · {LEVEL_LABELS[c.level]}
                  </span>
                  <span
                    style={{
                      color: solved ? 'var(--rl-success-text)' : 'var(--rl-text-muted)',
                    }}
                  >
                    {solved ? 'Aprobado' : `${c.estimatedMinutes}m`}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs font-medium rl-text-primary">
                  {c.title}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }
);
ChallengeSelectorDrawer.displayName = 'ChallengeSelectorDrawer';
