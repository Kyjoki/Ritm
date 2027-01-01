import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { calendarEntryStyle } from '../../lib/calendar-colors';
import { durationText, formatTime } from '../../lib/date';
import { useI18n } from '../../lib/i18n';
import type { CalendarOccurrence } from '../google-occurrences';
import { timedEntries, visibleSchedule } from './today-plan';

const MAX_ROWS = 6;

interface TodayScheduleProps {
  entries: CalendarOccurrence[];
  now: number;
  /** Why the list may be incomplete. */
  trouble: 'loading' | 'stale' | null;
  onOpen: (entry: CalendarOccurrence) => void;
  onCalendar: () => void;
}
export function TodaySchedule({ entries, now, trouble, onOpen, onCalendar }: TodayScheduleProps) {
  const { language, t: tr } = useI18n();
  const timed = timedEntries(entries);
  const shown = visibleSchedule(timed, now, MAX_ROWS);
  const allDay = entries.filter((entry) => entry.allDay);
  const hidden = timed.length - shown.length;
  const nowIndex = shown.findIndex((entry) => entry.start > now);
  const nowLine = (
    <div className="today-now" aria-hidden="true">
      {formatTime(now)}
      <i />
    </div>
  );
  const isEmpty = !timed.length && !allDay.length;
  return (
    <section className="panel today-card" aria-labelledby="today-schedule-title">
      <div className="today-card-head">
        <h2 id="today-schedule-title">{tr('Расписание')}</h2>
        <button type="button" className="today-link" onClick={onCalendar}>
          {tr('Календарь')} <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
      {allDay.map((entry) => (
        <button
          type="button"
          key={entry.key}
          className="today-event"
          style={calendarEntryStyle(entry)}
          onClick={() => onOpen(entry)}
        >
          <time>{tr('Весь день')}</time>
          <span>{entry.title}</span>
        </button>
      ))}
      {shown.map((entry, index) => (
        <Fragment key={entry.key}>
          {index === nowIndex ? nowLine : null}
          <button
            type="button"
            className={`today-event${entry.end <= now || entry.completed ? ' is-past' : ''}`}
            style={calendarEntryStyle(entry)}
            onClick={() => onOpen(entry)}
          >
            <time>{entry.startLabel ?? formatTime(entry.start)}</time>
            <span>
              {entry.title}
              <small>
                {entry.completed ? tr('Завершено') : durationText(entry.duration, language)}
              </small>
            </span>
          </button>
        </Fragment>
      ))}
      {shown.length && nowIndex < 0 ? nowLine : null}
      {hidden > 0 ? (
        <button type="button" className="today-link" onClick={onCalendar}>
          {tr('Ещё {count} в календаре', { count: hidden })}
        </button>
      ) : null}
      {trouble ? (
        <p className="today-note" role="status">
          {trouble === 'loading'
            ? tr('Загружаем календарь…')
            : tr('Здесь могут быть не все события.')}
        </p>
      ) : isEmpty ? (
        <p className="today-note">{tr('Встреч нет, день твой.')}</p>
      ) : null}
    </section>
  );
}
