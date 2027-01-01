import { Check, LoaderCircle, Plus } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import type { Habit } from '../../../shared/types';
import { durationText, formatTime } from '../../lib/date';
import { useI18n, type Language } from '../../lib/i18n';
import { SOON_MINUTES, type PlanItem } from './today-plan';
import { TodayRing } from './TodayRing';
import { doneText, sinceText } from './words';

const SPARKS = Array.from({ length: 12 }, (_, index) => {
  const angle = (index * Math.PI) / 6;
  return {
    '--x': `${Math.round(Math.cos(angle) * 130)}px`,
    '--y': `${Math.round(Math.sin(angle) * 95)}px`,
  } as CSSProperties;
});

interface TodayHeroProps {
  item: PlanItem | null;
  hasOthers: boolean;
  openHabits: Habit[];
  total: number;
  done: number;
  hasTasks: boolean;
  /** The plan is not known yet, so nothing may be called finished. */
  loading: boolean;
  /** Google does not answer: only the tasks of Ritm are known. */
  onlyRitm: boolean;
  busy: boolean;
  today: string;
  now: number;
  onDone: (item: PlanItem) => void;
  onOpen: (item: PlanItem) => void;
  onSkip: () => void;
  onAdd: () => void;
}

type Translate = ReturnType<typeof useI18n>['t'];
function whenText(item: PlanItem, now: number, today: string, language: Language, tr: Translate) {
  if (item.late) return sinceText(item.date, today, language);
  if (item.start === null) return item.urgent ? tr('Самое важное') : tr('Когда удобно');
  if (item.start > now) {
    const minutes = item.start - now;
    return minutes <= SOON_MINUTES
      ? tr('Через {count} мин', { count: minutes })
      : tr('Сегодня в {time}', { time: formatTime(item.start) });
  }
  return (item.end ?? 0) > now
    ? tr('Сейчас')
    : tr('Было на {time}', { time: formatTime(item.start) });
}

export function TodayHero(props: TodayHeroProps) {
  const { item, openHabits, total, done, hasTasks, loading, today, now } = props;
  const { language, t: tr } = useI18n();
  const ring = (
    <div
      className="today-count"
      role="img"
      aria-label={tr('Сделано {done} из {total}', { done, total })}
    >
      <TodayRing part={total ? done / total : 0} stroke={5} />
      <span aria-hidden="true">
        {done}/{total}
      </span>
    </div>
  );
  const card = (when: string, title: string, meta: string, actions?: ReactNode, aside = ring) => (
    <section className="today-main" aria-label={tr('Сейчас важно')}>
      <div className="today-main-top">
        <div>
          <p className="today-when">{when}</p>
          <h2>{title}</h2>
          <p className="today-main-meta">{meta}</p>
        </div>
        {aside}
      </div>
      {actions ? <div className="today-main-actions">{actions}</div> : null}
    </section>
  );

  if (item) {
    const time =
      item.start === null
        ? ''
        : [formatTime(item.start), item.duration && durationText(item.duration, language)]
            .filter(Boolean)
            .join(' · ');
    return card(
      whenText(item, now, today, language, tr),
      item.title,
      time || tr('Без точного времени'),
      <>
        {item.canTick ? (
          <button
            type="button"
            className="is-main"
            disabled={props.busy}
            onClick={() => props.onDone(item)}
          >
            {props.busy ? (
              <LoaderCircle size={18} className="spinning" aria-hidden="true" />
            ) : (
              <Check size={18} strokeWidth={2.6} aria-hidden="true" />
            )}
            {tr('Готово')}
          </button>
        ) : (
          <button type="button" className="is-main" onClick={() => props.onOpen(item)}>
            {tr('Открыть')}
          </button>
        )}
        {props.hasOthers ? (
          <button type="button" onClick={props.onSkip}>
            {tr('Другое дело')}
          </button>
        ) : null}
      </>,
    );
  }
  if (loading)
    return card(
      tr('Мой день'),
      tr('Собираем план'),
      tr('Загружаем задачи и календарь'),
      undefined,
      <LoaderCircle size={26} className="spinning" aria-hidden="true" />,
    );
  if (openHabits.length)
    return card(
      hasTasks ? tr('Дела закончены') : tr('Дел на сегодня нет'),
      tr('Остались привычки'),
      openHabits
        .slice(0, 3)
        .map((habit) => habit.title)
        .join(', '),
    );
  if (!total)
    return card(
      tr('Чистый лист'),
      tr('Что сегодня главное?'),
      tr('Хватит и одного дела.'),
      <button type="button" className="is-main" onClick={props.onAdd}>
        <Plus size={18} strokeWidth={2.6} aria-hidden="true" /> {tr('Добавить дело')}
      </button>,
      <span />,
    );
  return (
    <section className="today-main is-done" role="status">
      {SPARKS.map((style, index) => (
        <i key={index} className="today-spark" style={style} aria-hidden="true" />
      ))}
      <svg className="today-star" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 8C36 23 41 28 56 32C41 36 36 41 32 56C28 41 23 36 8 32C23 28 28 23 32 8Z" />
      </svg>
      <h2>{props.onlyRitm ? tr('Дела в Ritm сделаны') : tr('На сегодня всё')}</h2>
      <p className="today-main-meta">
        {props.onlyRitm
          ? tr('Календарь Google сейчас не обновляется.')
          : `${doneText(done, language)}. ${tr('Отдыхай с чистой совестью.')}`}
      </p>
    </section>
  );
}
