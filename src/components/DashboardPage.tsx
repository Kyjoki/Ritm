import { useRef, useState } from 'react';
import { CheckCheck, ChevronRight, CircleAlert, LoaderCircle, Plus } from 'lucide-react';
import type { GoogleCalendarEvent, Settings, Task, TaskInput } from '../../shared/types';
import { addDays, timeMinutes } from '../features/calendar-utils';
import type { CalendarOccurrence } from '../features/google-occurrences';
import { daysBetween } from '../features/goals/due';
import { habitProgress, habitTarget } from '../features/habit-utils';
import { TodayHabits } from '../features/today/TodayHabits';
import { TodayHero } from '../features/today/TodayHero';
import { TodaySchedule } from '../features/today/TodaySchedule';
import { TodayTasks, type TaskDay } from '../features/today/TodayTasks';
import {
  dayEntries,
  dayTasks,
  freeMinutes,
  nowQueue,
  pickNow,
  type PlanItem,
} from '../features/today/today-plan';
import { useReturning, useTodayData, useWide } from '../features/today/use-today';
import { daysWord, leftText } from '../features/today/words';
import { durationText, formatDate, greeting } from '../lib/date';
import { useI18n } from '../lib/i18n';
import { Orb } from './Orb';
import '../styles/today.css';

interface Props {
  tasks: Task[];
  googleEvents: GoogleCalendarEvent[];
  googleUncertain: boolean;
  googlePending: boolean;
  /** `reauth`: the access has ended and only the owner can give it again. */
  googleIssue: 'reauth' | 'error' | null;
  onGoogleReconnect: () => Promise<void>;
  onGoogleRetry: () => void;
  onGoogleEdit: (event: GoogleCalendarEvent, date: string) => void;
  onGoogleTaskToggle: (event: GoogleCalendarEvent) => Promise<void>;
  busyGoogleTaskIds?: ReadonlySet<string>;
  tasksPermissionMessage?: string;
  onEnableGoogleTasks?: () => Promise<void>;
  onQuickAdd: (title: string, date: string) => Promise<void>;
  settings: Settings;
  today: string;
  now: number;
  busyIds: Set<string>;
  onEdit: (task: Task) => void;
  onMove: (task: Task, date: string) => void;
  onCreate: (draft?: Partial<TaskInput>) => void;
  onToggle: (task: Task, occurrenceDate: string, completed: boolean) => void;
  onAI: (prompt?: string) => void;
  onCalendar: () => void;
  onHabits: () => void;
  onGoal: (name: string) => void;
  onProblem: (message: string) => void;
}
export function DashboardPage(props: Props) {
  const { tasks, googleEvents, googleIssue, settings, today, now } = props;
  const { language, t: tr } = useI18n();
  const [taskDay, setTaskDay] = useState<TaskDay>('today');
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const [googleTaskError, setGoogleTaskError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const quickInput = useRef<HTMLInputElement>(null);
  const isWide = useWide();
  const isBack = useReturning(today);
  const day = useTodayData(today, props.onProblem);

  const tomorrow = addDays(today, 1);
  const source = { tasks, googleEvents, today, timeZone: settings.timeZone, language };
  const entries = dayEntries({ ...source, date: today });
  const todayTasks = dayTasks({ ...source, date: today });
  const queue = nowQueue(todayTasks, entries, now);
  const current = pickNow(queue, skipped);
  const openHabits = day.habits.filter((habit) => habitProgress(habit, today) < habitTarget(habit));
  const total = todayTasks.length + day.habits.length;
  const left = todayTasks.filter((item) => !item.done).length + openHabits.length;
  const isLoading = props.googlePending || day.habitsState === 'loading';
  const free = props.googleUncertain
    ? 0
    : freeMinutes(
        entries,
        now,
        timeMinutes(settings.workDayStart),
        timeMinutes(settings.workDayEnd),
      );

  const isBusy = ({ source }: PlanItem) =>
    source.kind === 'ritm'
      ? props.busyIds.has(source.task.id)
      : (props.busyGoogleTaskIds?.has(source.event.id) ?? false);
  const openItem = ({ source, date }: PlanItem) =>
    source.kind === 'ritm' ? props.onEdit(source.task) : props.onGoogleEdit(source.event, date);
  const openEntry = (entry: CalendarOccurrence) =>
    entry.source === 'google'
      ? props.onGoogleEdit(entry.event, entry.date)
      : props.onEdit(entry.task);
  const tick = (item: PlanItem) => {
    if (item.source.kind === 'ritm') {
      props.onToggle(item.source.task, item.date, item.done);
      return;
    }
    setGoogleTaskError('');
    props
      .onGoogleTaskToggle(item.source.event)
      .catch((error: unknown) =>
        setGoogleTaskError(
          error instanceof Error ? error.message : tr('Не удалось изменить статус задачи Google.'),
        ),
      );
  };
  const skip = () =>
    setSkipped((old) => {
      const next = current ? [...old, current.key] : old;
      return queue.every((item) => next.includes(item.key)) ? [] : next;
    });
  /** Leads to Google; on success the page is left, so only a failure comes back. */
  const leaveTo = (open: () => Promise<void>, failed: string) => {
    if (leaving) return;
    setLeaving(true);
    open()
      .catch((error: unknown) => props.onProblem(error instanceof Error ? error.message : failed))
      .finally(() => setLeaving(false));
  };
  const addFirst = () => {
    setTaskDay('today');
    quickInput.current?.focus();
  };

  const name = settings.displayName.split(' ')[0];
  const isAllDone = total > 0 && left === 0 && !isLoading;
  const title = isBack
    ? tr('С возвращением')
    : isAllDone
      ? tr('Отличный день')
      : tr(greeting(Math.floor(now / 60)));
  const summary = () => {
    if (isBack && left) return tr('Начнём с одного дела.');
    if (left) return leftText(left, language);
    if (isLoading) return tr('Собираем план');
    return total ? tr('Всё важное сделано.') : tr('Свободный день.');
  };

  const hero = (
    <TodayHero
      key="hero"
      item={current}
      hasOthers={queue.length > 1}
      openHabits={openHabits}
      total={total}
      done={total - left}
      hasTasks={todayTasks.length > 0}
      loading={isLoading}
      onlyRitm={props.googleUncertain}
      busy={current ? isBusy(current) : false}
      today={today}
      now={now}
      onDone={tick}
      onOpen={openItem}
      onSkip={skip}
      onAdd={addFirst}
    />
  );
  const habits = (
    <TodayHabits
      key="habits"
      habits={day.habits}
      hasHabits={day.hasHabits}
      state={day.habitsState}
      today={today}
      onOpen={props.onHabits}
      onRetry={day.reloadHabits}
    />
  );
  const { goal } = day;
  const daysLeft = goal?.due ? daysBetween(today, goal.due) : 0;
  const deadline = goal ? (
    <button
      type="button"
      key="deadline"
      className="panel today-card today-row"
      onClick={() => props.onGoal(goal.n)}
    >
      <span className="today-days-left">
        {daysLeft || '!'}
        <small>{daysLeft ? daysWord(daysLeft, language) : tr('сегодня')}</small>
      </span>
      <span className="today-row-text">
        <small>{tr('Ближайший срок')}</small>
        <strong>{goal.n}</strong>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
  ) : null;
  const taskList = (
    <TodayTasks
      key="tasks"
      items={taskDay === 'today' ? todayTasks : dayTasks({ ...source, date: tomorrow })}
      undated={tasks.filter((task) => !task.date && !task.completed)}
      today={today}
      day={taskDay}
      onDay={setTaskDay}
      input={quickInput}
      isBusy={isBusy}
      onTick={tick}
      onOpen={openItem}
      onMove={(task) => props.onMove(task, tomorrow)}
      onAdd={(text) => props.onQuickAdd(text, taskDay === 'today' ? today : tomorrow)}
      onEdit={props.onEdit}
    >
      {googleTaskError ? (
        <p className="error-note" role="alert">
          {googleTaskError}
        </p>
      ) : null}
      {props.tasksPermissionMessage ? (
        <div className="today-note">
          <p>{props.tasksPermissionMessage}</p>
          {props.onEnableGoogleTasks ? (
            <button
              type="button"
              className="today-link"
              disabled={leaving}
              onClick={() =>
                leaveTo(
                  props.onEnableGoogleTasks!,
                  tr('Не удалось открыть подключение Google Tasks.'),
                )
              }
            >
              <CheckCheck size={16} aria-hidden="true" /> {tr('Подключить Google Tasks')}
            </button>
          ) : null}
        </div>
      ) : null}
    </TodayTasks>
  );
  const schedule = (
    <TodaySchedule
      key="schedule"
      entries={entries}
      now={now}
      trouble={props.googlePending ? 'loading' : props.googleUncertain ? 'stale' : null}
      onOpen={openEntry}
      onCalendar={props.onCalendar}
    />
  );
  const plan = (
    <button
      type="button"
      key="plan"
      className="panel today-card today-row"
      onClick={() =>
        props.onAI(tr('Спланируй мой день с учётом приоритетов и свободного времени.'))
      }
    >
      <Orb small />
      <span className="today-row-text">
        <strong>{tr('Спланировать день')}</strong>
        <small>
          {free
            ? tr('Свободно {duration}', { duration: durationText(free, language) })
            : tr('С помощником Ritm')}
        </small>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
  );

  return (
    <section className="page today-page" aria-labelledby="dashboard-title">
      <header className="today-head">
        <div>
          <p className="today-date">
            {formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' }, language)}
          </p>
          <h1 id="dashboard-title">
            {title}, {name}
          </h1>
          <p className="today-summary">{summary()}</p>
        </div>
        <button
          type="button"
          className="button button-primary today-create"
          aria-label={tr('Добавить запись')}
          onClick={() => props.onCreate({ date: today })}
        >
          <Plus size={20} aria-hidden="true" /> <span>{tr('Добавить запись')}</span>
        </button>
      </header>
      {googleIssue ? (
        <div className="today-issue" role="status">
          <CircleAlert size={21} aria-hidden="true" />
          <p>
            <strong>
              {googleIssue === 'reauth'
                ? tr('Google Calendar отключился')
                : tr('Календарь не обновился')}
            </strong>
            {googleIssue === 'reauth'
              ? tr('Новые события сюда не приходят.')
              : tr('Показываем то, что уже есть.')}
          </p>
          <button
            type="button"
            className="button button-primary"
            disabled={leaving}
            onClick={() =>
              googleIssue === 'reauth'
                ? leaveTo(props.onGoogleReconnect, tr('Не удалось подключить Google Calendar.'))
                : props.onGoogleRetry()
            }
          >
            {leaving ? <LoaderCircle size={16} className="spinning" aria-hidden="true" /> : null}
            {googleIssue === 'reauth' ? tr('Подключить') : tr('Повторить')}
          </button>
        </div>
      ) : null}
      {isWide ? (
        <div className="today-grid is-wide">
          <div>
            {hero}
            {taskList}
          </div>
          <div>
            {habits}
            {deadline}
            {schedule}
            {plan}
          </div>
        </div>
      ) : (
        <div className="today-grid">
          {hero}
          {habits}
          {deadline}
          {taskList}
          {schedule}
          {plan}
        </div>
      )}
    </section>
  );
}
