import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { GoalItem, Habit } from '../../../shared/types';
import { habitCanMarkOn } from '../habit-utils';
import { nearestGoal } from '../goals/due';
import {
  currentHabits,
  habitsState,
  loadHabits,
  onHabits,
  setToday,
  watchHabits,
} from '../goals/habits';
import { S, onChange } from '../goals/model';
import { loadGoals, watchGoals } from '../goals/store';
import { isReturning } from './today-plan';

const SEEN_KEY = 'ritm.day.seen.v1';
const WIDE = '(min-width: 900px)';

interface TodayData {
  habits: Habit[];
  hasHabits: boolean;
  habitsState: ReturnType<typeof habitsState>;
  reloadHabits: () => void;
  goal: GoalItem | null;
}
/** Habits of today and the nearest deadline, from the same stores that «Цели» uses. */
export function useTodayData(today: string, onProblem: (message: string) => void): TodayData {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const problem = useRef(onProblem);
  useLayoutEffect(() => {
    problem.current = onProblem;
  });
  useLayoutEffect(() => setToday(today), [today]);
  useEffect(() => {
    const tell = (message: string) => problem.current(message);
    const life = new AbortController();
    const stops = [onChange(redraw), onHabits(redraw), watchHabits(tell), watchGoals(tell)];
    // Without the goals the day is complete all the same; the next focus asks again.
    loadGoals(life.signal).catch(() => undefined);
    redraw();
    return () => {
      life.abort();
      stops.forEach((stop) => stop());
    };
  }, []);
  const active = currentHabits().filter((habit) => !habit.archived);
  return {
    habits: active.filter((habit) => habitCanMarkOn(habit, today, today)),
    hasHabits: active.length > 0,
    habitsState: habitsState(),
    reloadHabits: () => void loadHabits(),
    goal: nearestGoal(S.goals, today),
  };
}

function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null; // without storage every visit is an ordinary one
  }
}
/** Whether today is the first day after a break of several days. */
export function useReturning(today: string): boolean {
  const [returned] = useState(() => (isReturning(readSeen(), today) ? today : null));
  useEffect(() => {
    try {
      localStorage.setItem(SEEN_KEY, today);
    } catch {
      /* storage may be unavailable */
    }
  }, [today]);
  return returned === today;
}

const subscribeWide = (notify: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
/** Two columns on a wide screen. */
export const useWide = (): boolean =>
  useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
