import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyGoalsSnapshot, nextGoalsSnapshot } from '../server/goals.ts';
import { goalsMapSchema } from '../server/validation.ts';
import { byDeadline, daysBetween, isSoon, nearestGoal } from '../src/features/goals/due.ts';
import type { GoalItem, GoalsMap } from '../shared/types.ts';

const mapWith = (goals: GoalItem[]): GoalsMap => ({ ...emptyGoalsSnapshot().map, goals });
const goal = (n: string, due?: string | null, p = 0): GoalItem => ({
  n,
  d: 0,
  p,
  ...(due === undefined ? {} : { due }),
});
const stored = nextGoalsSnapshot(emptyGoalsSnapshot(), mapWith([goal('Read', '2027-03-01')]), 0);

test('a deadline must be a real date', () => {
  const ok = (due: unknown) =>
    goalsMapSchema.safeParse({ ...mapWith([]), goals: [{ n: 'Read', d: 0, p: 0, due }] }).success;
  assert.equal(ok('2027-03-01'), true);
  assert.equal(ok(null), true);
  assert.equal(ok('2027-02-30'), false);
  assert.equal(ok('soon'), false);
});

test('a page that does not know about deadlines keeps them', () => {
  const next = nextGoalsSnapshot(stored, mapWith([{ n: 'read', d: 2, p: 40 }, goal('New')]), 1);
  assert.deepEqual(next.map.goals, [
    { n: 'read', d: 2, p: 40, due: '2027-03-01' },
    { n: 'New', d: 0, p: 0 },
  ]);
});

test('null takes the stored deadline away', () => {
  assert.deepEqual(nextGoalsSnapshot(stored, mapWith([goal('Read', null)]), 1).map.goals, [
    { n: 'Read', d: 0, p: 0 },
  ]);
});

test('the nearest goal skips passed, finished and undated ones', () => {
  const goals = [
    goal('Past', '2026-12-31'),
    goal('Done', '2027-01-03', 100),
    goal('Later', '2027-02-01'),
    goal('Next', '2027-01-09'),
    goal('None'),
  ];
  assert.equal(nearestGoal(goals, '2027-01-02')?.n, 'Next');
  assert.equal(nearestGoal([goal('Today', '2027-01-02')], '2027-01-02')?.n, 'Today');
  assert.equal(nearestGoal([goal('Past', '2026-12-31')], '2027-01-02'), null);
});

test('days are counted by the calendar', () => {
  assert.equal(daysBetween('2027-01-30', '2027-02-02'), 3);
  assert.equal(daysBetween('2027-03-28', '2027-03-29'), 1);
  assert.equal(daysBetween('2027-01-02', '2027-01-01'), -1);
});

test('goals go by deadline, then without one, finished last', () => {
  const goals = [
    goal('Free'),
    goal('Done', '2027-01-03', 100),
    goal('Later', '2027-06-30'),
    goal('Next', '2027-01-11'),
    goal('Free too'),
  ];
  assert.deepEqual(
    byDeadline(goals).map((g) => g.n),
    ['Next', 'Later', 'Free', 'Free too', 'Done'],
  );
  assert.equal(goals[0].n, 'Free');
});

test('a goal stands out when less than 14 days are left', () => {
  const soon = (due: string | undefined, p = 0) => isSoon(goal('Read', due, p), '2027-01-02');
  assert.equal(soon('2027-01-15'), true);
  assert.equal(soon('2027-01-16'), false);
  assert.equal(soon('2026-12-30'), true);
  assert.equal(soon('2027-01-05', 100), false);
  assert.equal(soon(undefined), false);
});
