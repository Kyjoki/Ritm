import { Check, ListTodo, LoaderCircle, Plus } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import type { Task } from '../../../shared/types';
import { MotionList } from '../../components/Motion';
import { formatTime } from '../../lib/date';
import { useI18n } from '../../lib/i18n';
import type { PlanItem } from './today-plan';
import { sinceText } from './words';

const MAX_LATE = 3;
export type TaskDay = 'today' | 'tomorrow';

interface TaskRowProps {
  item: PlanItem;
  today: string;
  busy: boolean;
  onTick: (item: PlanItem) => void;
  onOpen: (item: PlanItem) => void;
  onMove: (task: Task) => void;
}
function TaskRow({ item, today, busy, onTick, onOpen, onMove }: TaskRowProps) {
  const { language, t: tr } = useI18n();
  const { source, done, canTick, late } = item;
  // A calendar entry moves in Google, so only tasks that live in the list move from here.
  const movable =
    late && !done && source.kind === 'ritm' && source.task.calendarEntry === false
      ? source.task
      : null;
  const notes = [
    late && !done ? sinceText(item.date, today, language) : '',
    item.urgent && !done ? tr('Важное') : '',
    source.kind === 'google' ? 'Google Tasks' : '',
    source.kind === 'google' && !canTick
      ? (source.event.taskUnavailableReason ?? tr('Статус пока недоступен'))
      : '',
  ].filter(Boolean);
  return (
    <div className={`today-task${done ? ' is-done' : ''}`} data-motion-key={item.key}>
      <button
        type="button"
        className="today-tick"
        disabled={busy}
        aria-pressed={canTick ? done : undefined}
        aria-label={
          canTick
            ? `${done ? tr('Вернуть в задачи') : tr('Выполнить')}: ${item.title}`
            : tr('Открыть задачу: {title}', { title: item.title })
        }
        onClick={() => (canTick ? onTick(item) : onOpen(item))}
      >
        {busy ? (
          <LoaderCircle size={20} className="spinning" aria-hidden="true" />
        ) : canTick ? (
          <span>
            <Check size={15} strokeWidth={3} aria-hidden="true" />
          </span>
        ) : (
          <ListTodo size={20} aria-hidden="true" />
        )}
      </button>
      <button type="button" className="today-task-name" onClick={() => onOpen(item)}>
        <strong>{item.title}</strong>
        {notes.length ? <small>{notes.join(' · ')}</small> : null}
      </button>
      {movable ? (
        <button
          type="button"
          className="today-chip"
          disabled={busy}
          aria-label={tr('Перенести на завтра: {title}', { title: item.title })}
          onClick={() => onMove(movable)}
        >
          {tr('На завтра')}
        </button>
      ) : item.start !== null ? (
        <time>{formatTime(item.start)}</time>
      ) : null}
    </div>
  );
}

interface TodayTasksProps {
  items: PlanItem[];
  undated: Task[];
  today: string;
  day: TaskDay;
  onDay: (day: TaskDay) => void;
  input: RefObject<HTMLInputElement | null>;
  isBusy: (item: PlanItem) => boolean;
  onTick: (item: PlanItem) => void;
  onOpen: (item: PlanItem) => void;
  onMove: (task: Task) => void;
  onAdd: (title: string) => Promise<void>;
  onEdit: (task: Task) => void;
  /** Messages about Google Tasks. */
  children?: ReactNode;
}
export function TodayTasks(props: TodayTasksProps) {
  const { items, undated, today, day, input, isBusy, onTick, onOpen, onMove } = props;
  const { t: tr } = useI18n();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [allLate, setAllLate] = useState(false);
  const inFlight = useRef(false);
  const openLate = items.filter((item) => item.late && !item.done);
  const hiddenLate = allLate ? [] : openLate.slice(MAX_LATE);
  const shown = items.filter((item) => !hiddenLate.includes(item));

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const text = title.trim();
    if (!text) input.current?.focus();
    if (!text || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await props.onAdd(text);
      // What was typed while the task was on its way stays in the field.
      setTitle((now) => (now.trim() === text ? '' : now));
      input.current?.focus();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : tr('Не удалось добавить задачу.'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const label = day === 'today' ? tr('Новая задача на сегодня') : tr('Новая задача на завтра');
  return (
    <section className="panel today-card" aria-labelledby="today-tasks-title">
      <div className="today-card-head">
        <h2 id="today-tasks-title">{tr('Задачи')}</h2>
        <div className="today-days" role="group" aria-label={tr('День для списка задач')}>
          {(['today', 'tomorrow'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={day === value}
              onClick={() => props.onDay(value)}
            >
              {value === 'today' ? tr('Сегодня') : tr('Завтра')}
            </button>
          ))}
        </div>
      </div>
      <MotionList className="today-tasks">
        {shown.map((item) => (
          <TaskRow
            key={item.key}
            item={item}
            today={today}
            busy={isBusy(item)}
            onTick={onTick}
            onOpen={onOpen}
            onMove={onMove}
          />
        ))}
      </MotionList>
      {hiddenLate.length ? (
        <button type="button" className="today-link" onClick={() => setAllLate(true)}>
          {tr('Ещё {count} с прошлых дней', { count: hiddenLate.length })}
        </button>
      ) : null}
      <form className="today-add" onSubmit={(event) => void add(event)}>
        <input
          ref={input}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label={label}
          placeholder={tr('Добавить задачу')}
          maxLength={160}
          autoComplete="off"
          enterKeyHint="done"
        />
        <button type="submit" disabled={busy} aria-label={label}>
          {busy ? (
            <LoaderCircle size={20} className="spinning" aria-hidden="true" />
          ) : (
            <Plus size={20} aria-hidden="true" />
          )}
        </button>
      </form>
      {error ? (
        <p className="error-note" role="alert">
          {error}
        </p>
      ) : null}
      {props.children}
      {undated.length ? (
        <details className="today-undated">
          <summary>{tr('Без даты: {count}', { count: undated.length })}</summary>
          {undated.map((task) => (
            <button type="button" key={task.id} onClick={() => props.onEdit(task)}>
              {task.title}
            </button>
          ))}
        </details>
      ) : null}
    </section>
  );
}
