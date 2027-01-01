import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { Habit } from '../shared/types';

const page = new EventTarget();
Object.assign(globalThis, {
  window: page,
  document: Object.assign(new EventTarget(), { hidden: false }),
});
const TODAY = '2027-01-06';
const habit = (patch: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  title: 'Walk',
  startDate: '2027-01-01',
  completedDates: [],
  createdAt: 'x',
  updatedAt: 'v1',
  ...patch,
});
let server: Habit[] = [];
let version = 1;
let down = false;
let writes: number[] = [];
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  if (down) throw new TypeError('offline');
  if (!init?.method || init.method === 'GET') return Response.json({ habits: server });
  const body = JSON.parse(String(init.body));
  if (init.method === 'POST') {
    const created = habit({ id: 'new', title: body.title });
    server = [...server, created];
    return Response.json({ habit: created }, { status: 201 });
  }
  const current = server.find((item) => url.includes(`/habits/${item.id}/`))!;
  if (body.expectedUpdatedAt !== current.updatedAt)
    return Response.json({ error: 'stale' }, { status: 409 });
  writes.push(body.count);
  const next = {
    ...current,
    updatedAt: `v${++version}`,
    progressByDate: { [TODAY]: body.count },
    completedDates: body.count >= (current.target ?? 1) ? [TODAY] : [],
  };
  server = server.map((item) => (item.id === next.id ? next : item));
  return Response.json({ habit: next });
}) as typeof fetch;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const model = await import('../src/features/goals/model');
const habits = await import('../src/features/goals/habits');
const messages: string[] = [];
habits.watchHabits((message) => messages.push(message));
habits.setToday(TODAY);

beforeEach(async () => {
  down = false;
  writes = [];
  messages.length = 0;
  server = [habit({ updatedAt: `v${++version}` })];
  model.replaceMap({
    core: null,
    dirs: Array(8).fill(null),
    acts: Array.from({ length: 8 }, (_, d) =>
      Array.from({ length: 8 }, (_, s) => (d === 0 && s === 0 ? { n: 'Walk' } : null)),
    ),
    also: {},
    links: { walk: 'h1' },
    goals: [],
    wishes: [],
  });
  await habits.loadHabits();
});

test('a tap marks the habit at once and on the server, the next one takes it back', async () => {
  habits.tapHabit('walk');
  assert.equal(habits.isDoneToday('walk'), true);
  await settle();
  assert.deepEqual(server[0].completedDates, [TODAY]);
  habits.tapHabit('walk');
  await settle();
  assert.equal(habits.isDoneToday('walk'), false);
  assert.deepEqual(writes, [1, 0]);
});

test('quick taps on a habit with an amount all count', async () => {
  server = [habit({ target: 8, updatedAt: `v${++version}` })];
  await habits.loadHabits();
  habits.tapHabit('walk');
  habits.tapHabit('walk');
  habits.tapHabit('walk');
  await settle();
  assert.equal(server[0].progressByDate?.[TODAY], 3);
  assert.equal(habits.habitOf('walk')?.progressByDate?.[TODAY], 3);
});

test('a tap goes on top of a mark made on another device', async () => {
  server = [habit({ target: 8, updatedAt: `v${++version}` })];
  await habits.loadHabits();
  server = [{ ...server[0], updatedAt: `v${++version}`, progressByDate: { [TODAY]: 4 } }];
  habits.tapHabit('walk');
  await settle();
  assert.equal(server[0].progressByDate?.[TODAY], 5);
  assert.deepEqual(messages, []);
});

test('without connection the mark returns and the owner is told', async () => {
  down = true;
  habits.tapHabit('walk');
  await settle();
  assert.equal(habits.isDoneToday('walk'), false);
  assert.equal(messages.length, 1);
});

test('a day off cannot be marked and a deleted habit leaves the action unlinked', async () => {
  const wednesday = 3;
  server = [
    habit({ weekdays: [0, 1, 2, 4, 5, 6].filter((d) => d !== wednesday), updatedAt: 'off' }),
  ];
  await habits.loadHabits();
  habits.tapHabit('walk');
  await settle();
  assert.deepEqual(writes, []);
  server = [];
  await habits.loadHabits();
  assert.equal(habits.habitOf('walk'), undefined);
  assert.equal(model.findAction('walk')?.name, 'Walk');
});

test('a new habit is created with the name of the action and linked', async () => {
  model.linkHabit('walk', null);
  await habits.createHabitFor(() => 'walk', 'Walk');
  assert.equal(model.habitLink('walk'), 'new');
  assert.equal(habits.habitOf('walk')?.title, 'Walk');
});

test('a mark of another habit does not spoil the recovery after a conflict', async () => {
  server = [
    habit({ target: 8, updatedAt: `v${++version}` }),
    habit({ id: 'h2', title: 'Read', updatedAt: `v${++version}` }),
  ];
  model.setSquare(1, 0, 'Read');
  model.linkHabit('read', 'h2');
  await habits.loadHabits();
  server = server.map((item) =>
    item.id === 'h1'
      ? { ...item, updatedAt: `v${++version}`, progressByDate: { [TODAY]: 4 } }
      : item,
  );
  habits.tapHabit('walk');
  await Promise.resolve();
  habits.tapHabit('read');
  await settle();
  assert.equal(server[0].progressByDate?.[TODAY], 5);
  assert.deepEqual(server[1].completedDates, [TODAY]);
  assert.deepEqual(messages, []);
});

test('an answer that left before a mark does not take the mark back', async () => {
  const late = habits.loadHabits();
  habits.tapHabit('walk');
  await settle();
  await late;
  assert.equal(habits.isDoneToday('walk'), true);
});

test('taps queued before midnight are sent for their own day', async () => {
  const next = '2027-01-07';
  const days: string[] = [];
  const normal = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.body)
      days.push(/\d{4}-\d\d-\d\d/.exec(url)?.[0] ?? JSON.parse(String(init.body)).date);
    return normal(url, init);
  }) as typeof fetch;
  server = [habit({ target: 8, updatedAt: `v${++version}` })];
  await habits.loadHabits();
  habits.tapHabit('walk');
  habits.tapHabit('walk');
  habits.setToday(next);
  habits.tapHabit('walk');
  await settle();
  globalThis.fetch = normal;
  habits.setToday(TODAY);
  assert.deepEqual(days.sort(), [TODAY, TODAY, next]);
});
