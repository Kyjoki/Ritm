// The habits behind the actions. Marks live in «Привычки»; the map keeps only which habit an action is.
import type { Habit } from '../../../shared/types';
import { api, ApiError } from '../../lib/api';
import { habitCanMarkOn, habitProgress, habitStep, habitTarget } from '../habit-utils';
import { findAction, habitLink, linkHabit, tr } from './model';

const SOURCE = 'goals';
/** Taps of one habit and day that the server has not confirmed yet. */
interface Taps {
  habit: string;
  day: string;
  delta: number;
}
let confirmed: Habit[] | null = null;
let failed = false;
let today = '';
let creating = false;
let reads = 0;
let shownRead = 0;
let changes = 0;
/** When a habit was last changed from here, counted in changes. */
const changedAt = new Map<string, number>();
let taps: readonly Taps[] = [];
const sending = new Set<string>();
const listeners = new Set<() => void>();
let complain: (message: string) => void = () => {};
const emit = () => listeners.forEach((listener) => listener());

export function onHabits(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getToday = (): string => today;
export function setToday(day: string): void {
  if (day === today) return;
  today = day;
  emit();
}
export const habitsState = (): 'loading' | 'failed' | 'ready' =>
  confirmed ? 'ready' : failed ? 'failed' : 'loading';

const clampTo = (habit: Habit, count: number) => Math.max(0, Math.min(habitTarget(habit), count));
/** The habit as the owner sees it: with the taps that are still on their way. */
function withTaps(habit: Habit): Habit {
  return taps.filter((tap) => tap.habit === habit.id).reduce(withTap, habit);
}
function withTap(habit: Habit, tap: Taps): Habit {
  const count = clampTo(habit, habitProgress(habit, tap.day) + tap.delta);
  const others = habit.completedDates.filter((date) => date !== tap.day);
  return {
    ...habit,
    progressByDate: { ...habit.progressByDate, [tap.day]: count },
    completedDates: count >= habitTarget(habit) ? [...others, tap.day].sort() : others,
  };
}
export const habitChoices = (): Habit[] => (confirmed ?? []).filter((habit) => !habit.archived);
/** All habits as the owner sees them, archived ones included. */
export const currentHabits = (): Habit[] => (confirmed ?? []).map(withTaps);
/** The habit of an action; undefined also when that habit has been deleted. */
export function habitOf(action: string): Habit | undefined {
  const link = habitLink(action);
  const habit = link && confirmed?.find((item) => item.id === link);
  return habit ? withTaps(habit) : undefined;
}
const doneOn = (habit: Habit, day: string) => habitProgress(habit, day) >= habitTarget(habit);
export function isDoneToday(action: string): boolean {
  const habit = habitOf(action);
  return habit !== undefined && !habit.archived && doneOn(habit, today);
}

/** Another section may have changed the habits; taps on their way are applied on top. */
export async function loadHabits(signal?: AbortSignal): Promise<void> {
  const read = ++reads,
    since = changes;
  try {
    const { habits } = await api.habits(signal);
    if (read < shownRead || signal?.aborted) return;
    shownRead = read;
    const next = withChangesAfter(since, habits);
    const same = JSON.stringify(next) === JSON.stringify(confirmed);
    confirmed = next;
    failed = false;
    if (!same) emit();
  } catch {
    if (signal?.aborted || confirmed) return;
    failed = true; // the card says so; the next visit or focus asks again
    emit();
  }
}
/** The answer may have left before a change made here: such habits keep their newer state. */
function withChangesAfter(since: number, habits: Habit[]): Habit[] {
  const newer = (confirmed ?? []).filter((habit) => (changedAt.get(habit.id) ?? 0) > since);
  const known = new Set(habits.map((habit) => habit.id));
  return [
    ...habits.map((habit) => newer.find((item) => item.id === habit.id) ?? habit),
    ...newer.filter((habit) => !known.has(habit.id)),
  ];
}
function keep(habit: Habit): void {
  changedAt.set(habit.id, ++changes);
  confirmed = (confirmed ?? []).map((item) => (item.id === habit.id ? habit : item));
}
const announce = () =>
  window.dispatchEvent(new CustomEvent('ritm:habits-changed', { detail: { source: SOURCE } }));

/** One tap adds a step for today; a tap on a finished day takes the last step back. */
export function tapHabit(action: string): void {
  const habit = habitOf(action);
  if (habit) tap(habit);
}
/** The same tap for a habit that no action of the map stands for. */
export function tapHabitById(habitId: string): void {
  const habit = currentHabits().find((item) => item.id === habitId);
  if (habit) tap(habit);
}
function tap(habit: Habit): void {
  if (!habitCanMarkOn(habit, today, today)) return;
  const step = doneOn(habit, today) ? -habitStep(habit) : habitStep(habit);
  const now = habitProgress(habit, today);
  addTaps({ habit: habit.id, day: today, delta: clampTo(habit, now + step) - now });
  emit();
  void send(habit.id);
}
const isSameDay = (a: Taps, b: Taps) => a.habit === b.habit && a.day === b.day;
function addTaps(added: Taps): void {
  const delta = added.delta + (taps.find((tap) => isSameDay(tap, added))?.delta ?? 0);
  const others = taps.filter((tap) => !isSameDay(tap, added));
  taps = delta ? [...others, { ...added, delta }] : others;
}
async function send(habitId: string): Promise<void> {
  if (sending.has(habitId)) return;
  sending.add(habitId);
  const next = () => taps.find((tap) => tap.habit === habitId);
  let retried = false;
  for (let tap = next(); tap; tap = next()) {
    const habit = confirmed?.find((item) => item.id === habitId);
    if (!habit) {
      taps = taps.filter((item) => item.habit !== habitId);
      break;
    }
    const count = clampTo(habit, habitProgress(habit, tap.day) + tap.delta);
    try {
      const answer = await api.setHabitProgress(habitId, tap.day, count, habit.updatedAt);
      addTaps({ ...tap, delta: -tap.delta }); // taps made meanwhile stay for the next request
      keep(answer.habit);
      retried = false;
      announce();
    } catch (error) {
      // Marked elsewhere meanwhile: the same tap goes on top of the fresh habit, once.
      const stale: boolean = error instanceof ApiError && error.status === 409 && !retried;
      retried = stale;
      if (!stale) {
        const failedTap = tap;
        taps = taps.filter((item) => !isSameDay(item, failedTap));
        complain(error instanceof Error ? error.message : tr('Не удалось изменить отметку.'));
      }
      await loadHabits();
    }
    emit();
  }
  sending.delete(habitId);
}

/** A new everyday habit named like the action, linked at once. `action` names it after renames too. */
export async function createHabitFor(action: () => string, title: string): Promise<void> {
  if (creating) return;
  creating = true;
  try {
    const { habit } = await api.createHabit({ title });
    changedAt.set(habit.id, ++changes);
    confirmed = [...(confirmed ?? []), habit];
    if (findAction(action())) linkHabit(action(), habit.id);
    else complain(tr('Привычка создана, но действие уже изменилось. Свяжите их вручную.'));
    announce();
  } catch (error) {
    complain(error instanceof Error ? error.message : tr('Не удалось создать привычку.'));
  } finally {
    creating = false;
    emit();
  }
}

/** Keep the marks fresh while the section is open. */
export function watchHabits(onProblem: (message: string) => void): () => void {
  complain = onProblem;
  const life = new AbortController();
  const refresh = (event?: Event) => {
    const from = (event as CustomEvent<{ source?: string } | null> | undefined)?.detail;
    if (!document.hidden && from?.source !== SOURCE) void loadHabits(life.signal);
  };
  const options = { signal: life.signal };
  window.addEventListener('focus', refresh, options);
  window.addEventListener('online', refresh, options);
  window.addEventListener('ritm:habits-changed', refresh, options);
  refresh();
  return () => life.abort();
}
