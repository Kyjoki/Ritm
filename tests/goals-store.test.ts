import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GoalsMap, GoalsSnapshot } from '../shared/types';

const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, value),
  removeItem: (key: string) => void values.delete(key),
};
const UNSENT = 'ritm.goals.unsent.v1';
const page = Object.assign(new EventTarget(), {
  setTimeout: () => 1,
  clearTimeout: () => undefined,
  localStorage: storage,
});
Object.assign(globalThis, {
  window: page,
  document: Object.assign(new EventTarget(), { hidden: false }),
});
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

const empty = (): GoalsMap => ({
  core: null,
  dirs: Array(8).fill(null),
  acts: Array.from({ length: 8 }, () => Array(8).fill(null)),
  also: {},
  goals: [],
  wishes: [],
});
let server: GoalsSnapshot = { map: empty(), revision: 1 };
let mode: 'ok' | 'lost' | 'down' = 'ok';
globalThis.fetch = (async (_url: string, init?: RequestInit) => {
  if (mode === 'down') throw new TypeError('offline');
  if (init?.method !== 'PATCH') return Response.json(server);
  const body = JSON.parse(String(init.body)) as { map: GoalsMap; expectedRevision: number };
  if (body.expectedRevision !== server.revision)
    return Response.json({ error: 'conflict', code: 'GOALS_CONFLICT' }, { status: 409 });
  server = { map: body.map, revision: server.revision + 1 };
  if (mode === 'lost') throw new TypeError('the answer got lost');
  return Response.json(server);
}) as typeof fetch;

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const messages: string[] = [];
const model = await import('../src/features/goals/model');
const store = await import('../src/features/goals/store');
store.watchGoals((message) => messages.push(message));

test('a change whose answer got lost does not cost the later ones', async () => {
  await store.loadGoals();
  mode = 'lost';
  model.addWish('A');
  await settle();
  mode = 'down';
  model.addWish('B');
  await settle();
  assert.ok(values.has(UNSENT));
  messages.length = 0;
  mode = 'ok';
  await store.loadGoals();
  await settle();
  assert.deepEqual(server.map.wishes, ['B', 'A']);
  assert.deepEqual(model.S.wishes, ['B', 'A']);
  assert.deepEqual(messages, []);
  assert.equal(values.has(UNSENT), false);
});

test('a newer map of another device is shown, not overwritten', async () => {
  server = { map: { ...empty(), wishes: ['phone'] }, revision: server.revision + 1 };
  model.addWish('C');
  await settle();
  assert.deepEqual(server.map.wishes, ['phone']);
  assert.deepEqual(model.S.wishes, ['phone']);
  assert.deepEqual(messages, ['conflict']);
});

test('an older answer does not replace a newer map', async () => {
  const old = server;
  model.addWish('D');
  await settle();
  const now = server;
  server = old;
  await store.loadGoals();
  server = now;
  assert.deepEqual(model.S.wishes, ['D', 'phone']);
});

test('the full list refuses a new wish and says so', async () => {
  messages.length = 0;
  model.replaceMap({ ...empty(), wishes: Array.from({ length: 200 }, (_, i) => `w${i}`) });
  model.addWish('one more');
  assert.equal(model.S.wishes.length, 200);
  assert.equal(messages.length, 1);
});
