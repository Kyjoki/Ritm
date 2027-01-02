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

const actionsOnMap = (acts: GoalsMap['acts']): Set<string | undefined> =>
  new Set(acts.flatMap((row) => row.map((a) => a?.n.trim().toLowerCase())));

/** Links whose action is still on the map. */
function linksOnMap(links: GoalsMap['links'] = {}, acts: GoalsMap['acts']): GoalsMap['links'] {
  const alive = actionsOnMap(acts);
  return Object.fromEntries(Object.entries(links).filter(([key]) => alive.has(key)));
}

/** A page older than a field of a goal sends goals without it: keep what is stored. */
function completeGoals(goals: GoalItem[], stored: GoalItem[], onMap: GoalsMap['acts']): GoalItem[] {
  const alive = actionsOnMap(onMap);
  const before = new Map(stored.map((goal) => [goal.n.trim().toLowerCase(), goal]));
  return goals.map((goal) => {
    const old = before.get(goal.n.trim().toLowerCase());
    const due = goal.due === undefined ? old?.due : goal.due;
    const acts = [...new Set(goal.acts ?? old?.acts)].filter((key) => alive.has(key));
    return {
      n: goal.n,
      d: goal.d,
      p: goal.p,
      ...(due ? { due } : {}),
      ...(acts.length ? { acts } : {}),
    };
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
  const goals = completeGoals(parsed.goals, current.map.goals, parsed.acts);
  return { map: { ...parsed, links, goals }, revision: current.revision + 1 };
}
