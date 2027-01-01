import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/index.ts';
import { emptyGoalsSnapshot, nextGoalsSnapshot } from '../server/goals.ts';
import { goalsMapSchema } from '../server/validation.ts';
import type { GoalsMap, GoalsSnapshot } from '../shared/types.ts';

const empty = () => emptyGoalsSnapshot().map;
const withAction = (n: string): GoalsMap => ({
  ...empty(),
  acts: empty().acts.map((row, d) => (d === 0 ? [{ n }, ...row.slice(1)] : row)),
});

test('a new goal map has eight directions with eight empty squares', () => {
  assert.equal(goalsMapSchema.safeParse(empty()).success, true);
  assert.equal(empty().dirs.length, 8);
  assert.ok(empty().acts.every((row) => row.length === 8 && row.every((cell) => cell === null)));
});

test('the goal map rejects wrong shapes, long names and repeated texts', () => {
  const bad = (patch: Record<string, unknown>) =>
    assert.equal(goalsMapSchema.safeParse({ ...empty(), ...patch }).success, false);
  bad({ dirs: [] });
  bad({ acts: empty().acts.slice(1) });
  bad({ core: 'a'.repeat(61) });
  bad({ extra: true });
  bad({ also: { walk: [8] } });
  bad({ wishes: ['Tea', 'tea'] });
  bad({ goals: [{ n: 'Read', d: 0, p: 101 }] });
  bad({
    goals: [
      { n: 'Read', d: 0, p: 1 },
      { n: 'READ', d: 1, p: 1 },
    ],
  });
});

test('a stale revision is refused and the accepted one grows by one', () => {
  const first = nextGoalsSnapshot(emptyGoalsSnapshot(), withAction(' Walk '), 0);
  assert.equal(first.revision, 1);
  assert.deepEqual(first.map.acts[0][0], { n: 'Walk' });
  assert.throws(() => nextGoalsSnapshot(first, empty(), 0), { code: 'GOALS_CONFLICT' });
});

test('links to habits are kept when an older page does not send them', () => {
  const habit = '11111111-1111-4111-8111-111111111111';
  const linked = nextGoalsSnapshot(
    emptyGoalsSnapshot(),
    { ...withAction('Walk'), links: { walk: habit } },
    0,
  );
  const { links: _links, ...old } = withAction('Walk');
  assert.deepEqual(nextGoalsSnapshot(linked, old, 1).map.links, { walk: habit });
  const { links: _none, ...renamed } = withAction('Jog');
  assert.deepEqual(nextGoalsSnapshot(linked, renamed, 1).map.links, {});
  assert.deepEqual(nextGoalsSnapshot(linked, { ...old, links: {} }, 1).map.links, {});
  assert.equal(goalsMapSchema.safeParse({ ...old, links: { walk: 'not an id' } }).success, false);
});

test('goals API needs the owner session, saves the map and reports conflicts', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ritm-goals-api-'));
  const instance = createApp({
    dataDir: directory,
    seed: false,
    env: { NODE_ENV: 'test', APP_PASSWORD: 'goals-test-password' },
  });
  const server = instance.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
    await instance.close();
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep));
    rmSync(directory, { recursive: true, force: true });
  });
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.equal((await fetch(root + '/api/goals')).status, 401);
  const login = await fetch(root + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'maksim', password: 'goals-test-password' }),
  });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const read = async () =>
    (await (
      await fetch(root + '/api/goals', { headers: { Cookie: cookie } })
    ).json()) as GoalsSnapshot;
  const write = (body: unknown) =>
    fetch(root + '/api/goals', {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'Accept-Language': 'en' },
      body: JSON.stringify(body),
    });
  assert.equal((await read()).revision, 0);
  assert.equal((await write({ map: withAction('Walk'), expectedRevision: 0 })).status, 200);
  const stale = await write({ map: empty(), expectedRevision: 0 });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'GOALS_CONFLICT');
  const invalid = await write({ map: { core: 1 }, expectedRevision: 1 });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /names must not repeat/);
  assert.deepEqual((await read()).map.acts[0][0], { n: 'Walk' });
});
