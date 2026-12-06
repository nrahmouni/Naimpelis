import type { FlashcardSm2Record } from '../../../shared/reactLabMerge';

export type Sm2Quality = 0 | 2 | 4 | 5;

const DAY_MS = 24 * 60 * 60 * 1000;

export function createInitialSm2Record(cardId: string, now = Date.now()): FlashcardSm2Record {
  return {
    cardId,
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    dueAt: now,
    lastReviewedAt: 0,
    updatedAt: now,
  };
}

/**
 * Classic SuperMemo SM-2 spaced repetition update (pure function).
 */
export function reviewFlashcardSm2(
  prev: FlashcardSm2Record | undefined,
  cardId: string,
  quality: Sm2Quality,
  now = Date.now()
): FlashcardSm2Record {
  const base = prev || createInitialSm2Record(cardId, now);
  let repetitions = base.repetitions;
  let intervalDays = base.intervalDays;
  let easeFactor = base.easeFactor;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    repetitions += 1;
  }

  easeFactor =
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  if (easeFactor < 1.3) easeFactor = 1.3;

  return {
    cardId,
    easeFactor: Number(easeFactor.toFixed(2)),
    intervalDays,
    repetitions,
    dueAt: now + intervalDays * DAY_MS,
    lastReviewedAt: now,
    updatedAt: now,
  };
}
