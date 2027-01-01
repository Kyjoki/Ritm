import type { GoalItem, GoalsMap, GoalsSnapshot } from '../shared/types.ts';
import { AppError } from './errors.ts';
import { goalsMapSchema } from './validation.ts';

const SIDE = 8;

export function emptyGoalsSnapshot(): GoalsSnapshot {
  return {
    map: {
      core: null,
      dirs: Array.from({ length: SIDE }, () => null),
      acts: Array.from({ length: SIDE }, () => Array.from({ length: SIDE }, () => null)),
      also: {},
      links: {},
      goals: [],
      wishes: [],
    },
    revision: 0,
  };
}

/** Links whose action is still on the map. */
function linksOnMap(links: GoalsMap['links'] = {}, acts: GoalsMap['acts']): GoalsMap['links'] {
  const alive = new Set(acts.flatMap((row) => row.map((a) => a?.n.trim().toLowerCase())));
  return Object.fromEntries(Object.entries(links).filter(([key]) => alive.has(key)));
}

/** A page opened before deadlines existed sends goals without the field: keep what is stored. */
function goalsWithDue(goals: GoalItem[], stored: GoalItem[]): GoalItem[] {
  const dueOf = new Map(stored.map((goal) => [goal.n.trim().toLowerCase(), goal.due]));
  return goals.map((goal) => {
    const due = goal.due === undefined ? dueOf.get(goal.n.trim().toLowerCase()) : goal.due;
    return { n: goal.n, d: goal.d, p: goal.p, ...(due ? { due } : {}) };
  });
}

/** The next stored document; an old copy from another device never replaces a newer one. */
export function nextGoalsSnapshot(
  current: GoalsSnapshot,
  map: GoalsMap,
  expectedRevision: number,
): GoalsSnapshot {
  if (current.revision !== expectedRevision)
    throw new AppError(
      409,
      'GOALS_CONFLICT',
      'Цели изменились на другом устройстве. Показана свежая версия.',
    );
  const parsed = goalsMapSchema.parse(map);
  // A page opened before this field existed does not send it and must not erase it.
  const links = parsed.links ?? linksOnMap(current.map.links, parsed.acts);
  const goals = goalsWithDue(parsed.goals, current.map.goals);
  return { map: { ...parsed, links, goals }, revision: current.revision + 1 };
}
