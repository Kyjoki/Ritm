// What «Мой день» shows: the tasks of a day, the one thing to do now and the free time.
import type { GoogleCalendarEvent, Task } from '../../../shared/types';
import type { Language } from '../../lib/i18n';
import { dateInZone } from '../../lib/date';
import { addDays, getDayOccurrences } from '../calendar-utils';
import { calendarOccurrences, type CalendarOccurrence } from '../google-occurrences';

export const SOON_MINUTES = 60;
const RETURN_AFTER_DAYS = 3;

export type TimedEntry = CalendarOccurrence & { start: number; end: number };
export type PlanSource =
  { kind: 'ritm'; task: Task } | { kind: 'google'; event: GoogleCalendarEvent };
export interface PlanItem {
  key: string;
  title: string;
  /** Day the item belongs to; earlier than today for a late task. */
  date: string;
  start: number | null;
  end: number | null;
  duration: number | null;
  done: boolean;
  /** False when Google has not told whether the task is done: it cannot be ticked. */
  canTick: boolean;
  late: boolean;
  urgent: boolean;
  isEvent: boolean;
  source: PlanSource;
}
interface PlanInput {
  tasks: readonly Task[];
  googleEvents: readonly GoogleCalendarEvent[];
  date: string;
  today: string;
  timeZone: string;
  language: Language;
}

const isGoogleTask = (entry: CalendarOccurrence): boolean =>
  entry.source === 'google' && Boolean(entry.event.taskLink || entry.event.googleTask);

/** Everything the calendar holds on a day; quick tasks live only in the list. */
export function dayEntries({
  tasks,
  googleEvents,
  date,
  timeZone,
  language,
}: Omit<PlanInput, 'today'>): CalendarOccurrence[] {
  return calendarOccurrences([...tasks], [...googleEvents], date, timeZone, language).filter(
    (entry) => entry.source === 'google' || entry.task.calendarEntry !== false,
  );
}
export const timedEntries = (entries: readonly CalendarOccurrence[]): TimedEntry[] =>
  entries
    .filter((entry): entry is TimedEntry => entry.start !== null && entry.end !== null)
    .toSorted((a, b) => a.start - b.start);

function fromEntry(entry: CalendarOccurrence): PlanItem {
  const google = entry.source === 'google';
  const googleTask = google ? entry.event.googleTask : undefined;
  const isEvent = google ? !isGoogleTask(entry) : entry.task.kind !== 'task';
  return {
    key: entry.key,
    title: entry.title,
    date: entry.date,
    start: entry.start,
    end: entry.end,
    duration: entry.start === null ? null : entry.duration,
    done: googleTask ? googleTask.status === 'completed' : entry.completed,
    canTick: !isEvent && (!google || Boolean(googleTask)),
    late: false,
    urgent: !google && entry.task.priority === 'high',
    isEvent,
    source: google ? { kind: 'google', event: entry.event } : { kind: 'ritm', task: entry.task },
  };
}

/** Late tasks stay in the list on the day they are finally done. */
function lateTasks({ tasks, today, timeZone }: PlanInput): PlanItem[] {
  const doneToday = (task: Task) => dateInZone(timeZone, new Date(task.updatedAt)) === today;
  return tasks
    .filter(
      (task) =>
        task.kind === 'task' &&
        task.repeat === 'none' &&
        task.date !== null &&
        task.date < today &&
        (!task.completed || doneToday(task)),
    )
    .toSorted((a, b) => b.date!.localeCompare(a.date!))
    .map((task) => ({
      key: `late:${task.id}`,
      title: task.title,
      date: task.date!,
      start: null,
      end: null,
      duration: null,
      done: task.completed,
      canTick: true,
      late: true,
      urgent: false,
      isEvent: false,
      source: { kind: 'ritm', task },
    }));
}
const LAST = 1441;
const byOrder = (a: PlanItem, b: PlanItem): number =>
  Number(a.done) - Number(b.done) ||
  Number(a.late) - Number(b.late) ||
  (a.start ?? LAST) - (b.start ?? LAST) ||
  Number(b.urgent) - Number(a.urgent);

/** The task list of a day; the list of today also holds what is left from earlier days. */
export function dayTasks(input: PlanInput): PlanItem[] {
  const own = getDayOccurrences(
    input.tasks.filter((task) => task.kind === 'task'),
    input.date,
    input.language,
  ).map(({ task, date, start, end, key, completed }): PlanItem => ({
    key,
    title: task.title,
    date,
    start,
    end,
    duration: start === null ? null : task.duration,
    done: completed,
    canTick: true,
    late: false,
    urgent: task.priority === 'high',
    isEvent: false,
    source: { kind: 'ritm', task },
  }));
  const google = dayEntries(input).filter(isGoogleTask).map(fromEntry);
  // A task that runs past midnight is still on the list of today by itself.
  const listed = new Set(own.map((item) => item.source.kind === 'ritm' && item.source.task.id));
  const late = (input.date === input.today ? lateTasks(input) : []).filter(
    (item) => item.source.kind === 'ritm' && !listed.has(item.source.task.id),
  );
  return [...google, ...own, ...late].toSorted(byOrder);
}

/** Smaller comes first; null keeps an event out until it is close. */
function rankNow(item: PlanItem, now: number): number | null {
  const { start, end } = item;
  if (item.late) return 6;
  if (start === null) return item.isEvent ? null : item.urgent ? 3 : 4;
  if (start <= now && (end ?? start) > now) return 0;
  if (start > now && start - now <= SOON_MINUTES) return 1;
  if (item.isEvent) return null;
  return start <= now ? 2 : 5;
}
/** What to do now, best first: the plan of the hour, then tasks without a time, then the rest. */
export function nowQueue(
  tasks: readonly PlanItem[],
  entries: readonly CalendarOccurrence[],
  now: number,
): PlanItem[] {
  const events = timedEntries(entries)
    .map(fromEntry)
    .filter((item) => item.isEvent);
  return [...events, ...tasks]
    .filter((item) => !item.done)
    .flatMap((item) => {
      const rank = rankNow(item, now);
      return rank === null ? [] : [{ item, rank }];
    })
    .toSorted((a, b) => a.rank - b.rank || (a.item.start ?? LAST) - (b.item.start ?? LAST))
    .map(({ item }) => item);
}
/** First item the owner has not put aside; once all are put aside the queue starts again. */
export const pickNow = (queue: readonly PlanItem[], skipped: readonly string[]): PlanItem | null =>
  queue.find((item) => !skipped.includes(item.key)) ?? queue[0] ?? null;

/** Minutes of the working day that are still ahead and not taken. */
export function freeMinutes(
  entries: readonly CalendarOccurrence[],
  now: number,
  workStart: number,
  workEnd: number,
): number {
  const from = Math.max(workStart, now);
  const busy = entries
    .filter((entry) => entry.busy)
    .map((entry) => [
      Math.max(from, entry.allDay ? workStart : (entry.start ?? workEnd)),
      Math.min(workEnd, entry.allDay ? workEnd : (entry.end ?? workStart)),
    ])
    .filter(([start, end]) => end > start)
    .toSorted((a, b) => a[0] - b[0]);
  const taken = busy.reduce(
    (state, [start, end]) => ({
      minutes: state.minutes + Math.max(0, end - Math.max(start, state.until)),
      until: Math.max(state.until, end),
    }),
    { minutes: 0, until: from },
  );
  return Math.max(0, workEnd - from - taken.minutes);
}

/** A part of a long schedule that always holds what is going on now. */
export function visibleSchedule(
  entries: readonly TimedEntry[],
  now: number,
  limit: number,
): TimedEntry[] {
  const next = entries.findIndex((entry) => entry.end > now);
  const first = next < 0 ? entries.length : Math.max(0, next - 1);
  const start = Math.max(0, Math.min(first, entries.length - limit));
  return entries.slice(start, start + limit);
}

/** True after a break of several days on this device. */
export const isReturning = (lastSeen: string | null, today: string): boolean =>
  lastSeen !== null &&
  /^\d{4}-\d{2}-\d{2}$/.test(lastSeen) &&
  addDays(lastSeen, RETURN_AFTER_DAYS) <= today;
