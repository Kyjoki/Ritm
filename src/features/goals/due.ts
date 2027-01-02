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

const SOON_DAYS = 14;
/** Less than two weeks are left, or the day has passed and the goal is not finished. */
export const isSoon = (goal: GoalItem, today: string): boolean =>
  Boolean(goal.due && today && goal.p < 100 && daysBetween(today, goal.due) < SOON_DAYS);

/** Deadlines first, the nearest on top; then goals without one; finished goals last. */
export function byDeadline(goals: readonly GoalItem[]): GoalItem[] {
  const group = (goal: GoalItem) => (goal.p >= 100 ? 2 : goal.due ? 0 : 1);
  return goals.toSorted((a, b) => {
    const order = group(a) - group(b);
    return order || (group(a) ? 0 : (a.due ?? '').localeCompare(b.due ?? ''));
  });
}
