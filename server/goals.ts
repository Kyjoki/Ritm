import type { GoalsMap, GoalsSnapshot } from '../shared/types.ts';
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
      goals: [],
      wishes: [],
    },
    revision: 0,
  };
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
  return { map: goalsMapSchema.parse(map), revision: current.revision + 1 };
}
