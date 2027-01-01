import test from 'node:test';
import assert from 'node:assert/strict';
import type { GoogleCalendarEvent, Task } from '../shared/types.ts';
import {
  dayEntries,
  dayTasks,
  freeMinutes,
  isReturning,
  nowQueue,
  pickNow,
  timedEntries,
  visibleSchedule,
} from '../src/features/today/today-plan.ts';

const TODAY = '2027-01-02';
const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const task = (id: string, patch: Partial<Task> = {}): Task => ({
  id,
  title: id,
  description: '',
  kind: 'task',
  date: TODAY,
  time: null,
  duration: 30,
  priority: 'normal',
  completed: false,
  repeat: 'none',
  completedDates: [],
  calendarEntry: false,
  createdAt: '2027-01-01T08:00:00.000Z',
  updatedAt: '2027-01-01T08:00:00.000Z',
  ...patch,
});
const event = (id: string, from: string, to: string, patch: Partial<GoogleCalendarEvent> = {}) =>
  ({
    id,
    title: id,
    start: { dateTime: `${TODAY}T${from}:00Z` },
    end: { dateTime: `${TODAY}T${to}:00Z` },
    allDay: false,
    busy: true,
    ...patch,
  }) as GoogleCalendarEvent;
const input = (tasks: Task[], googleEvents: GoogleCalendarEvent[] = [], date = TODAY) => ({
  tasks,
  googleEvents,
  date,
  today: TODAY,
  timeZone: 'UTC',
  language: 'ru' as const,
});
const queueAt = (time: string, tasks: Task[], events: GoogleCalendarEvent[] = []) =>
  nowQueue(dayTasks(input(tasks, events)), dayEntries(input(tasks, events)), at(time)).map(
    (item) => item.title,
  );

test('what is going on or about to start comes before everything else', () => {
  const tasks = [
    task('late', { date: '2027-01-01' }),
    task('any'),
    task('important', { priority: 'high' }),
    task('soon', { time: '10:45' }),
    task('evening', { time: '18:00' }),
    task('passed', { time: '08:00' }),
  ];
  assert.deepEqual(queueAt('10:00', tasks, [event('meeting', '09:30', '10:30')]), [
    'meeting',
    'soon',
    'passed',
    'important',
    'any',
    'evening',
    'late',
  ]);
});

test('an event is offered only while it is near, and never after it', () => {
  const events = [event('meeting', '15:00', '16:00')];
  assert.deepEqual(queueAt('10:00', [task('any')], events), ['any']);
  assert.deepEqual(queueAt('14:30', [task('any')], events), ['meeting', 'any']);
  assert.deepEqual(queueAt('16:00', [task('any')], events), ['any']);
});

test('another task goes round and starts again', () => {
  const queue = nowQueue(dayTasks(input([task('a'), task('b')])), [], at('10:00'));
  const first = pickNow(queue, [])!;
  const second = pickNow(queue, [first.key])!;
  assert.notEqual(first.key, second.key);
  assert.equal(pickNow(queue, [first.key, second.key])!.key, first.key);
  assert.equal(pickNow([], []), null);
});

test('a Google task without a known status cannot be ticked', () => {
  const unknown = event('unknown', '09:00', '09:30', { taskLink: true });
  const known = event('known', '10:00', '10:30', {
    taskLink: true,
    googleTask: { status: 'completed' } as GoogleCalendarEvent['googleTask'],
  });
  const items = dayTasks(input([], [unknown, known, event('meeting', '11:00', '12:00')]));
  assert.deepEqual(
    items.map(({ title, done, canTick }) => [title, done, canTick]),
    [
      ['unknown', false, false],
      ['known', true, true],
    ],
  );
});

test('late tasks belong to today only and stay there on the day they are done', () => {
  const tasks = [
    task('late', { date: '2026-12-30' }),
    task('done today', {
      date: '2026-12-30',
      completed: true,
      updatedAt: `${TODAY}T09:00:00.000Z`,
    }),
    task('done before', { date: '2026-12-30', completed: true }),
    task('tomorrow', { date: '2027-01-03' }),
  ];
  const titles = (date: string) => dayTasks(input(tasks, [], date)).map((item) => item.title);
  assert.deepEqual(titles(TODAY), ['late', 'done today']);
  assert.deepEqual(titles('2027-01-03'), ['tomorrow']);
});

test('a task that runs past midnight is listed once', () => {
  const night = task('night', { date: '2027-01-01', time: '23:30', duration: 120 });
  assert.equal(dayTasks(input([night])).length, 1);
});

test('quick tasks stay out of the schedule', () => {
  assert.equal(dayEntries(input([task('quick', { time: '10:00' })])).length, 0);
});

test('free time counts overlapping entries once and only what is ahead', () => {
  const entries = dayEntries(
    input([], [event('a', '10:00', '12:00'), event('b', '11:00', '13:00')]),
  );
  assert.equal(freeMinutes(entries, at('08:00'), at('09:00'), at('18:00')), 6 * 60);
  assert.equal(freeMinutes(entries, at('12:30'), at('09:00'), at('18:00')), 5 * 60);
  assert.equal(freeMinutes(entries, at('20:00'), at('09:00'), at('18:00')), 0);
});

test('a long schedule keeps the present in view', () => {
  const hours = Array.from({ length: 10 }, (_, index) => String(index + 8).padStart(2, '0'));
  const entries = timedEntries(
    dayEntries(
      input(
        [],
        hours.map((hour) => event(`e${hour}`, `${hour}:00`, `${hour}:30`)),
      ),
    ),
  );
  const first = (time: string) => visibleSchedule(entries, at(time), 4)[0].title;
  assert.equal(first('07:00'), 'e08');
  assert.equal(first('12:10'), 'e11');
  assert.equal(first('23:00'), 'e14');
});

test('a return is a break of three days or more', () => {
  assert.equal(isReturning(null, TODAY), false);
  assert.equal(isReturning('2026-12-31', TODAY), false);
  assert.equal(isReturning('2026-12-30', TODAY), true);
  assert.equal(isReturning('broken', TODAY), false);
});
