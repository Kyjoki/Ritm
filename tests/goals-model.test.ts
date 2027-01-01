import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { GoalsMap } from '../shared/types';
import * as model from '../src/features/goals/model';

const { S } = model;
const names = (d: number) => S.acts[d].map((a) => a?.n ?? null);
const row = (...list: string[]) =>
  Array.from({ length: 8 }, (_, i) => (list[i] ? { n: list[i] } : null));
let saved: GoalsMap[] = [];

beforeEach(() => {
  saved = [];
  model.onPersist((map) => saved.push(map));
  model.replaceMap({
    core: null,
    dirs: Array(8).fill(null),
    acts: [row('Walk', 'Water'), row('walk', 'Read'), ...Array.from({ length: 6 }, () => row())],
    also: { water: [3] },
    goals: [{ n: 'Run 10 km', d: 0, p: 40 }],
    wishes: ['See the sea', 'Learn to cook'],
  });
});

test('the same text in two directions is one action', () => {
  const walk = model.findAction('walk');
  assert.deepEqual(walk?.dirs, [0, 1]);
  assert.equal(model.actionList().length, 3);
});

test('renaming changes every copy and keeps the links', () => {
  assert.equal(model.renameAction('water', ' Tea '), 'tea');
  assert.equal(names(0)[1], 'Tea');
  assert.deepEqual(S.also, { tea: [3] });
  model.renameAction('walk', 'Jog');
  assert.deepEqual([names(0)[0], names(1)[0]], ['Jog', 'Jog']);
});

test('renaming to an action of the same direction leaves one square', () => {
  model.renameAction('water', 'Walk');
  assert.deepEqual(names(0).filter(Boolean), ['Walk']);
  assert.deepEqual(S.also, { walk: [3] });
});

test('undo of a removal does not overwrite squares filled meanwhile', () => {
  const undo = model.removeAction('walk');
  assert.equal(model.findAction('walk'), undefined);
  model.setSquare(0, 0, 'Stretch');
  undo();
  assert.equal(names(0)[0], 'Stretch');
  assert.equal(names(1)[0], 'walk');
});

test('undo of a removal returns the links', () => {
  model.removeAction('water')();
  assert.deepEqual(model.findAction('water')?.dirs, [0, 3]);
});

test('a duplicate in one direction is refused and nothing is sent', () => {
  model.setSquare(0, 4, 'WATER');
  assert.equal(names(0)[4], null);
  assert.equal(saved.length, 0);
});

test('a link switches on and off, the home direction stays', () => {
  const water = () => model.findAction('water')!;
  model.toggleLink(water(), 5);
  assert.deepEqual(water().dirs, [0, 3, 5]);
  model.toggleLink(water(), 3);
  model.toggleLink(water(), 0);
  assert.deepEqual(water().dirs, [0, 5]);
});

test('action names of object members are ordinary text', () => {
  model.addAction(2, 0, 'constructor');
  assert.deepEqual(model.findAction('constructor')?.dirs, [2]);
});

test('a wish becomes a goal and undo returns it to its place', () => {
  const undo = model.wishToGoal('Learn to cook', 7);
  assert.deepEqual(S.goals[0], { n: 'Learn to cook', d: 7, p: 0 });
  assert.deepEqual(S.wishes, ['See the sea']);
  undo();
  assert.deepEqual(S.wishes, ['See the sea', 'Learn to cook']);
  assert.equal(S.goals.length, 1);
});

test('undo of a wish keeps a goal that existed before', () => {
  model.addWish('run 10 KM');
  model.wishToGoal('run 10 KM', 2)();
  assert.deepEqual(S.goals, [{ n: 'Run 10 km', d: 0, p: 40 }]);
});

test('goal changes do not touch an equal goal or the saved snapshots', () => {
  model.addGoal('Save money', 4);
  model.setGoal(S.goals[0], { n: 'Run 10 km' });
  assert.equal(S.goals[0].n, 'Save money');
  model.setGoal(S.goals[0], { p: 50 });
  assert.equal(saved[0].goals[0].p, 0);
  assert.equal(S.goals[0].p, 50);
});

test('undo of an emptied square returns the action with its links', () => {
  const undo = model.clearSquare(0, 1);
  assert.equal(names(0)[1], null);
  undo();
  assert.equal(names(0)[1], 'Water');
  assert.deepEqual(model.findAction('water')?.dirs, [0, 3]);
});

test('undo of an emptied square keeps what was written there meanwhile', () => {
  const undo = model.clearSquare(0, 0);
  model.setSquare(0, 0, 'Stretch');
  undo();
  assert.equal(names(0)[0], 'Stretch');
});

test('duplicates are reported to the caller', () => {
  assert.equal(model.addGoal('run 10 KM', 2), false);
  assert.equal(model.addWish('see the SEA'), false);
  assert.equal(model.setSquare(0, 4, 'WATER'), false);
  assert.equal(model.addWish('Fly'), true);
  assert.equal(saved.length, 1);
});

test('a habit follows its action through renames, and leaves with it', () => {
  model.linkHabit('walk', 'h1');
  model.renameAction('walk', 'Jog');
  assert.deepEqual(S.links, { jog: 'h1' });
  model.setSquare(0, 0, 'Run');
  assert.deepEqual(S.links, { jog: 'h1' }, 'the other copy keeps the habit');
  model.setSquare(1, 0, 'Hike');
  assert.deepEqual(S.links, { hike: 'h1' });
  const undo = model.removeAction('hike');
  assert.deepEqual(S.links, {});
  undo();
  assert.deepEqual(S.links, { hike: 'h1' });
  model.clearSquare(1, 0)();
  assert.deepEqual(S.links, { hike: 'h1' });
  model.linkHabit('hike', null);
  assert.deepEqual(saved.at(-1)?.links, {});
});

test('an action that is not on the map cannot be linked', () => {
  model.linkHabit('nothing', 'h1');
  assert.deepEqual(S.links, {});
  assert.equal(saved.length, 0);
});

test('a map stored before the links existed opens without them', () => {
  const { links: _links, ...old } = S;
  model.replaceMap({ ...old, links: undefined });
  assert.equal(model.habitLink('walk'), undefined);
  assert.deepEqual(S.links, {});
});
