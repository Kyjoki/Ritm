// Data of the section. Both looks read `S` and change it only inside save(() => { S.field = newValue }).
import type { GoalItem, GoalsMap } from '../../../shared/types';
import { getLanguage, translate } from '../../lib/i18n';

export const SIDE = 8;
export const NAME_MAX = 60;
export const TEXT_MAX = 90;
/** The server keeps no more than this. */
const LIST_MAX = { goals: 100, wishes: 200 };
const DEFAULT_CORE = 'Главная цель';
const DEFAULT_DIRS = ['Здоровье', 'Учёба', 'Работа', 'Язык', 'Деньги', 'Дом', 'Люди', 'Отдых'];

/** One action, however many squares hold its text. */
export interface Action {
  id: string;
  name: string;
  /** Direction of its first square. */
  home: number;
  dirs: number[];
}

export const S: GoalsMap & { links: Record<string, string> } = {
  core: null,
  dirs: [],
  acts: [],
  also: {},
  links: {},
  goals: [],
  wishes: [],
};

export const tr = (source: string, values?: Record<string, string | number>): string =>
  translate(getLanguage(), source, values);
export const id = (text: string): string => text.trim().toLowerCase();
export const dirName = (d: number): string =>
  d < 0 ? (S.core ?? tr(DEFAULT_CORE)) : (S.dirs[d] ?? tr(DEFAULT_DIRS[d]));
/** Position 0..8 in a 3×3 square → slot 0..7, or -1 for the middle. */
export const around = (i: number): number => (i < 4 ? i : i === 4 ? -1 : i - 1);

const listeners = new Set<() => void>();
let persist: (map: GoalsMap) => void = () => {};
let refuse: (message: string) => void = () => {};
const emit = () => listeners.forEach((listener) => listener());

export function onChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const onPersist = (next: (map: GoalsMap) => void): void => {
  persist = next;
};
export const onRefuse = (next: (message: string) => void): void => {
  refuse = next;
};
/** Tells the owner when the list is full. */
export function hasRoom(list: keyof typeof LIST_MAX): boolean {
  if (S[list].length < LIST_MAX[list]) return true;
  refuse(tr('Список заполнен. Удалите лишнее, чтобы добавить новое.'));
  return false;
}
/** Show a document that came from the server. */
export function replaceMap(map: GoalsMap): void {
  Object.assign(S, map, { links: map.links ?? {} });
  emit();
}
const linksOf = (key: string): number[] => (Object.hasOwn(S.also, key) ? S.also[key] : []);
/** Id of the habit that stands behind an action. */
export const habitLink = (key: string): string | undefined =>
  Object.hasOwn(S.links, key) ? S.links[key] : undefined;
/** For use inside save(): a link that is already there stays. */
function giveHabit(key: string, habit: string | undefined): void {
  if (habit && !habitLink(key)) S.links = { ...S.links, [key]: habit };
}
export function linkHabit(key: string, habit: string | null): void {
  if (!findAction(key) || habitLink(key) === (habit ?? undefined)) return;
  save(() => {
    const { [key]: _old, ...rest } = S.links;
    S.links = habit ? { ...rest, [key]: habit } : rest;
  });
}

/** For use inside save(): the goals of one action follow its new text. */
function renameInGoals(key: string, next: string): void {
  if (key === next) return;
  S.goals = S.goals.map((g) =>
    g.acts?.includes(key)
      ? { ...g, acts: [...new Set(g.acts.map((k) => (k === key ? next : k)))] }
      : g,
  );
}
/** For use inside save(): ties the action to these goals again. */
function giveGoals(key: string, goals: string[]): void {
  S.goals = S.goals.map((g) =>
    goals.includes(id(g.n)) && !g.acts?.includes(key)
      ? { ...g, acts: [...(g.acts ?? []), key] }
      : g,
  );
}
export const goalsOf = (key: string): GoalItem[] => S.goals.filter((g) => g.acts?.includes(key));
const goalIdsOf = (key: string) => goalsOf(key).map((g) => id(g.n));
export const goalActions = (goal: GoalItem): Action[] =>
  actionList().filter((a) => goal.acts?.includes(a.id));
/** Ties an action to a goal or unties it. */
export function toggleGoalAction(goal: GoalItem, key: string): void {
  const acts = goal.acts ?? [];
  if (!findAction(key)) return;
  setGoal(goal, { acts: acts.includes(key) ? acts.filter((k) => k !== key) : [...acts, key] });
}

export function save(change: () => void): void {
  change();
  const alive = new Set(S.acts.flat().flatMap((a) => (a ? [id(a.n)] : [])));
  S.also = Object.fromEntries(
    Object.entries(S.also).filter(([key, dirs]) => dirs.length > 0 && alive.has(key)),
  );
  S.links = Object.fromEntries(Object.entries(S.links).filter(([key]) => alive.has(key)));
  S.goals = S.goals.map((g) =>
    g.acts?.some((key) => !alive.has(key))
      ? { ...g, acts: g.acts.filter((key) => alive.has(key)) }
      : g,
  );
  persist({ ...S });
  emit();
}

/** Same text in several squares is one action linked to several directions. */
export function actionList(): Action[] {
  const map = new Map<string, Action>();
  S.acts.forEach((row, d) =>
    row.forEach((a) => {
      if (!a) return;
      const key = id(a.n);
      const known = map.get(key);
      if (!known) map.set(key, { id: key, name: a.n, home: d, dirs: [d] });
      else if (!known.dirs.includes(d)) known.dirs.push(d);
    }),
  );
  return [...map.values()].map((a) => ({
    ...a,
    dirs: [...new Set([...a.dirs, ...linksOf(a.id)])],
  }));
}
export const findAction = (key: string): Action | undefined =>
  actionList().find((a) => a.id === key);
export const freeSlot = (d: number): number => S.acts[d].findIndex((a) => !a);
export const filled = (d: number): number => S.acts[d].filter(Boolean).length;
export const isIn = (d: number, key: string): boolean =>
  S.acts[d].some((a) => a !== null && id(a.n) === key);
/** First square that holds this action. */
export function spotOf(key: string): { d: number; s: number } {
  const d = S.acts.findIndex((_, i) => isIn(i, key));
  return { d, s: d < 0 ? -1 : S.acts[d].findIndex((a) => a !== null && id(a.n) === key) };
}

const withSquare = (d: number, s: number, value: string) =>
  S.acts.map((row, r) =>
    r === d ? row.map((a, i) => (i === s ? (value ? { n: value } : null) : a)) : row,
  );
/** Write the text of one square; empty text clears it. False when the direction already has this action. */
export function setSquare(d: number, s: number, value: string): boolean {
  const old = S.acts[d][s];
  if ((old?.n ?? '') === value) return true;
  if (value && id(value) !== (old ? id(old.n) : '') && isIn(d, id(value))) return false;
  save(() => {
    const links = old && value ? linksOf(id(old.n)) : [];
    const habit = old && value ? habitLink(id(old.n)) : undefined;
    S.acts = withSquare(d, s, value);
    // A new name of the action takes the habit along, unless the old action still stands elsewhere.
    if (old && value && !findAction(id(old.n))) {
      giveHabit(id(value), habit);
      renameInGoals(id(old.n), id(value));
    }
    if (links.length)
      S.also = { ...S.also, [id(value)]: [...new Set([...linksOf(id(value)), ...links])] };
  });
  return true;
}
/** Empties one square and returns the way back. */
export function clearSquare(d: number, s: number): () => void {
  const old = S.acts[d][s];
  const key = id(old?.n ?? '');
  const links = linksOf(key),
    habit = habitLink(key),
    goals = goalIdsOf(key);
  setSquare(d, s, '');
  return () =>
    save(() => {
      if (!old) return;
      if (!S.acts[d][s] && !isIn(d, key)) S.acts = withSquare(d, s, old.n);
      S.also = { ...S.also, [key]: [...new Set([...linksOf(key), ...links])] };
      giveHabit(key, habit);
      giveGoals(key, goals);
    });
}
export const addAction = (d: number, s: number, name: string): boolean =>
  s >= 0 && name.trim() !== '' && setSquare(d, s, name.trim());
/** Renames every copy of the action; returns the id it has afterwards. */
export function renameAction(key: string, name: string): string {
  const text = name.trim();
  const now = findAction(key);
  if (!text || !now || text === now.name) return key;
  const next = id(text);
  save(() => {
    const links = [...new Set([...linksOf(next), ...linksOf(key)])];
    S.acts = S.acts.map((row) => {
      // Joining an action that already stands in this block must not leave two equal squares.
      const taken = next !== key && row.some((a) => a !== null && id(a.n) === next);
      return row.map((a) => (a && id(a.n) === key ? (taken ? null : { n: text }) : a));
    });
    S.also = { ...S.also, [next]: links };
    giveHabit(next, habitLink(key));
    renameInGoals(key, next);
  });
  return next;
}
/** Removes every copy of the action and returns the way back. */
export function removeAction(key: string): () => void {
  const before = S.acts;
  const links = linksOf(key),
    habit = habitLink(key),
    goals = goalIdsOf(key);
  save(() => {
    S.acts = S.acts.map((row) => row.map((a) => (a && id(a.n) === key ? null : a)));
  });
  return () =>
    save(() => {
      S.acts = S.acts.map((row, d) => {
        if (isIn(d, key)) return row;
        return row.map((a, s) => {
          const old = before[d][s];
          return !a && old && id(old.n) === key ? old : a;
        });
      });
      S.also = { ...S.also, [key]: [...new Set([...linksOf(key), ...links])] };
      giveHabit(key, habit);
      giveGoals(key, goals);
    });
}
/** A link can be a copy of the action in another block or a plain "also affects". Both switch off here. */
export function toggleLink(action: Action, d: number): void {
  if (d === action.home) return;
  const on = action.dirs.includes(d);
  save(() => {
    const also = linksOf(action.id);
    S.also = { ...S.also, [action.id]: on ? also.filter((x) => x !== d) : [...also, d] };
    if (on)
      S.acts = S.acts.map((row, r) =>
        r === d ? row.map((a) => (a && id(a.n) === action.id ? null : a)) : row,
      );
  });
}
export function renameDir(d: number, name: string): void {
  const text = name.trim();
  if (!text || text === dirName(d)) return;
  save(() => {
    if (d < 0) S.core = text;
    else S.dirs = S.dirs.map((old, i) => (i === d ? text : old));
  });
}

const hasText = (list: string[], text: string) => list.some((n) => id(n) === id(text));
export const hasGoal = (text: string): boolean =>
  hasText(
    S.goals.map((g) => g.n),
    text,
  );
/** False when there is such a goal already or the list is full. */
export function addGoal(n: string, d: number): boolean {
  if (hasGoal(n) || !hasRoom('goals')) return false;
  save(() => (S.goals = [{ n, d, p: 0 }, ...S.goals]));
  return true;
}
export function setGoal(goal: GoalItem, patch: Partial<GoalItem>): void {
  if (patch.n !== undefined && id(patch.n) !== id(goal.n) && hasGoal(patch.n)) return;
  save(() => (S.goals = S.goals.map((g) => (id(g.n) === id(goal.n) ? { ...g, ...patch } : g))));
}
/** null takes the deadline away. */
export const setDue = (goal: GoalItem, due: string | null): void => {
  if ((goal.due ?? null) !== due) setGoal(goal, { due });
};
export function removeGoal(goal: GoalItem): () => void {
  const at = S.goals.findIndex((g) => id(g.n) === id(goal.n));
  const old = S.goals[at];
  save(() => (S.goals = S.goals.filter((_, i) => i !== at)));
  return () => {
    if (old && !hasGoal(old.n)) save(() => (S.goals = S.goals.toSpliced(at, 0, old)));
  };
}
export function addWish(text: string): boolean {
  if (hasText(S.wishes, text) || !hasRoom('wishes')) return false;
  save(() => (S.wishes = [text, ...S.wishes]));
  return true;
}
export function renameWish(old: string, text: string): void {
  if (id(text) !== id(old) && hasText(S.wishes, text)) return;
  save(() => (S.wishes = S.wishes.map((n) => (n === old ? text : n))));
}
const restoreWish = (at: number, text: string) => {
  if (!hasText(S.wishes, text)) S.wishes = S.wishes.toSpliced(at, 0, text);
};
export function removeWish(text: string): () => void {
  const at = S.wishes.indexOf(text);
  save(() => (S.wishes = S.wishes.filter((n) => n !== text)));
  return () => save(() => restoreWish(at, text));
}
export function wishToGoal(text: string, d: number): () => void {
  const at = S.wishes.indexOf(text);
  const isNew = !hasGoal(text);
  save(() => {
    S.wishes = S.wishes.filter((n) => n !== text);
    if (isNew) S.goals = [{ n: text, d, p: 0 }, ...S.goals];
  });
  return () =>
    save(() => {
      if (isNew) S.goals = S.goals.filter((g) => id(g.n) !== id(text));
      restoreWish(at, text);
    });
}
