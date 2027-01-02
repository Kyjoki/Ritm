import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { emptyGoalsSnapshot, nextGoalsSnapshot } from '../server/goals.ts';
import type { GoalsMap } from '../shared/types';
import * as model from '../src/features/goals/model';

const { S } = model;
const row = (...list: string[]) =>
  Array.from({ length: 8 }, (_, i) => (list[i] ? { n: list[i] } : null));
const map = (): GoalsMap => ({
  core: null,
  dirs: Array(8).fill(null),
  acts: [row('Walk', 'Water'), row('walk', 'Read'), ...Array.from({ length: 6 }, () => row())],
  also: {},
  links: {},
  goals: [
    { n: 'Run 10 km', d: 0, p: 0, acts: ['walk'] },
    { n: 'Feel well', d: 0, p: 0, acts: ['walk', 'water'] },
  ],
  wishes: [],
});
const actsOf = (i: number) => S.goals[i].acts;

beforeEach(() => {
  model.onPersist(() => {});
  model.replaceMap(map());
});

test('a goal shows only its own actions', () => {
  assert.deepEqual(
    model.goalActions(S.goals[0]).map((a) => a.name),
    ['Walk'],
  );
  assert.deepEqual(
    model.goalsOf('walk').map((g) => g.n),
    ['Run 10 km', 'Feel well'],
  );
});

test('an action is tied and untied; an unknown one is refused', () => {
  model.toggleGoalAction(S.goals[0], 'read');
  assert.deepEqual(actsOf(0), ['walk', 'read']);
  model.toggleGoalAction(S.goals[0], 'walk');
  assert.deepEqual(actsOf(0), ['read']);
  model.toggleGoalAction(S.goals[0], 'nothing');
  assert.deepEqual(actsOf(0), ['read']);
});

test('a new name of the action stays tied', () => {
  model.renameAction('walk', 'Jog');
  assert.deepEqual([actsOf(0), actsOf(1)], [['jog'], ['jog', 'water']]);
  model.renameAction('water', 'Jog');
  assert.deepEqual(actsOf(1), ['jog']);
  model.setSquare(1, 1, 'Swim');
  assert.equal(model.goalActions(S.goals[1]).length, 1);
});

test('renaming one square of two leaves the goal with the old action', () => {
  model.setSquare(0, 0, 'Jog');
  assert.deepEqual(actsOf(0), ['walk']);
  model.setSquare(0, 1, 'Tea');
  assert.deepEqual(actsOf(1), ['walk', 'tea']);
});

test('a removed action leaves the goals and comes back with undo', () => {
  const undo = model.removeAction('walk');
  assert.deepEqual([actsOf(0), actsOf(1)], [[], ['water']]);
  undo();
  assert.deepEqual([actsOf(0), actsOf(1)], [['walk'], ['water', 'walk']]);
  model.clearSquare(0, 1)();
  assert.deepEqual(actsOf(1), ['walk', 'water']);
});

test('the server keeps ties for an older page and drops lost actions', () => {
  const stored = nextGoalsSnapshot(emptyGoalsSnapshot(), map(), 0);
  const older = { ...map(), goals: map().goals.map(({ n, d, p }) => ({ n, d, p })) };
  assert.deepEqual(nextGoalsSnapshot(stored, older, 1).map.goals, map().goals);
  const noWater = { ...older, acts: [row('Walk'), ...older.acts.slice(1)] };
  assert.deepEqual(nextGoalsSnapshot(stored, noWater, 1).map.goals[1].acts, ['walk']);
  const untied = { ...map(), goals: [{ n: 'Run 10 km', d: 0, p: 0, acts: [] }] };
  assert.deepEqual(nextGoalsSnapshot(stored, untied, 1).map.goals, [
    { n: 'Run 10 km', d: 0, p: 0 },
  ]);
});
