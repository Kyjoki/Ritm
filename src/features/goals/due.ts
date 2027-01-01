import type { GoalItem } from '../../../shared/types';

const DAY_MS = 86_400_000;

/** Whole days from one local date to another; negative when it has passed. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** The unfinished goal whose deadline comes first, today included. */
export function nearestGoal(goals: readonly GoalItem[], today: string): GoalItem | null {
  return goals.reduce<GoalItem | null>((best, goal) => {
    if (!goal.due || goal.due < today || goal.p >= 100) return best;
    return !best?.due || goal.due < best.due ? goal : best;
  }, null);
}
