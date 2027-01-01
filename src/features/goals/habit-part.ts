// «Привычка» in the card of an action, the same in both looks: choose, mark today, see the week.
import type { Habit } from '../../../shared/types';
import { getLanguage } from '../../lib/i18n';
import {
  habitCanMarkOn,
  habitDayFraction,
  habitDayState,
  habitProgress,
  habitStreak,
  habitTarget,
  habitWeek,
  type HabitDayState,
} from '../habit-utils';
import { findAction, habitLink, id, linkHabit, tr } from './model';
import {
  createHabitFor,
  getToday,
  habitChoices,
  habitOf,
  habitsState,
  isDoneToday,
  tapHabit,
} from './habits';
import { activeElement, h, icon } from './dom';
import { streakWord } from './words';

const DAY_NAMES: Record<HabitDayState, string> = {
  done: 'Сделано',
  part: 'Начато',
  miss: 'Не отмечено',
  off: 'Выходной',
  future: 'Ещё впереди',
};
const dayText = (day: string, weekday: 'narrow' | 'long') =>
  new Intl.DateTimeFormat(getLanguage(), { weekday, timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );

function week(habit: Habit): HTMLElement {
  const today = getToday();
  return h(
    'ol',
    { class: 'habit-week' },
    habitWeek(today).map((day) => {
      const state = habitDayState(habit, day, today);
      return h(
        'li',
        {
          class: `is-${state}${day === today ? ' is-today' : ''}`,
          style: `--part:${habitDayFraction(habit, day)}`,
          'aria-label': `${dayText(day, 'long')}: ${tr(DAY_NAMES[state])}`,
        },
        h('span', { 'aria-hidden': 'true' }, dayText(day, 'narrow')),
        h('i', { 'aria-hidden': 'true' }),
      );
    }),
  );
}
function markText(habit: Habit): string {
  const today = getToday();
  if (habit.archived) return tr('Привычка в архиве');
  if (!habitCanMarkOn(habit, today, today)) return tr('Сегодня выходной');
  if (habitTarget(habit) === 1) return tr('Сделано сегодня');
  return `${habitProgress(habit, today)} / ${habitTarget(habit)} ${habit.unit ?? ''}`.trim();
}

/** `key` names the action now: its text may change while the card is open. */
export function habitPart(key: () => string): { el: HTMLElement; refresh: () => void } {
  let open = false;
  const el = h('section', { class: 'habit' });
  const button = (part: string, cls: string, onclick: () => void, ...kids: (Node | string)[]) =>
    h('button', { type: 'button', class: cls, 'data-part': part, onclick }, ...kids);

  function linked(habit: Habit): Node[] {
    const today = getToday(),
      done = isDoneToday(key()),
      streak = habitStreak(habit, today);
    const mark = button(
      'mark',
      'habit-mark',
      () => tapHabit(key()),
      h('span', { class: 'habit-tick' }, icon(done ? 'done' : 'plus')),
      markText(habit),
    );
    mark.disabled = !habitCanMarkOn(habit, today, today);
    mark.setAttribute('aria-pressed', String(done));
    mark.setAttribute('aria-label', `${habit.title}: ${markText(habit)}`);
    const unlink = button('unlink', 'habit-unlink', () => linkHabit(key(), null), icon('close'));
    unlink.title = tr('Убрать связь с привычкой');
    unlink.setAttribute('aria-label', unlink.title);
    return [
      h(
        'div',
        { class: 'habit-head' },
        h('span', { class: 'habit-name' }, habit.title),
        streak ? h('span', { class: 'habit-streak' }, streakWord(streak)) : '',
        unlink,
      ),
      week(habit),
      mark,
    ];
  }
  function choices(): Node[] {
    const name = findAction(key())?.name ?? '';
    const list = habitChoices(),
      same = (habit: Habit) => id(habit.title) === id(name);
    const ordered = [...list.filter(same), ...list.filter((habit) => !same(habit))];
    const choose = (run: () => void) => () => {
      open = false;
      run();
    };
    const options = ordered.map((habit) =>
      button(
        habit.id,
        'habit-option',
        choose(() => linkHabit(key(), habit.id)),
        icon('repeat'),
        h('span', {}, habit.title),
      ),
    );
    if (!name || list.some(same)) return options;
    const create = button(
      'create',
      'habit-option',
      choose(() => void createHabitFor(key, name)),
      icon('plus'),
      h('span', {}, tr('Создать «{name}»', { name })),
    );
    return [create, ...options];
  }
  function unlinked(): Node[] {
    const state = habitsState();
    if (state === 'failed')
      return [h('p', { class: 'habit-note' }, tr('Не удалось загрузить привычки.'))];
    const toggle = button(
      'toggle',
      'habit-toggle',
      () => {
        open = !open;
        refresh();
      },
      icon('repeat'),
      h('span', {}, tr('Связать с привычкой')),
      icon('arrow'),
    );
    toggle.disabled = state === 'loading';
    toggle.setAttribute('aria-expanded', String(open));
    return open ? [toggle, h('div', { class: 'habit-options' }, choices())] : [toggle];
  }
  function refresh() {
    const held = el.contains(activeElement())
      ? (activeElement() as HTMLElement).dataset.part
      : undefined;
    const scroll = el.querySelector('.habit-options')?.scrollTop ?? 0;
    const habit = habitOf(key());
    // While the habits are on their way a linked action must not look unlinked.
    const waiting = habitLink(key()) !== undefined && habitsState() === 'loading';
    if (habit) open = false;
    const fresh = h(
      'div',
      {},
      h('h3', {}, tr('Привычка')),
      ...(habit ? linked(habit) : waiting ? [] : unlinked()),
    );
    // Redrawing the same card would swallow a press that has just begun on it.
    if (fresh.innerHTML === el.innerHTML) return;
    el.replaceChildren(...fresh.childNodes);
    const options = el.querySelector('.habit-options');
    if (options) options.scrollTop = scroll;
    if (!held) return;
    const parts = [...el.querySelectorAll<HTMLButtonElement>('[data-part]:not(:disabled)')];
    (
      parts.find((part) => part.dataset.part === held) ??
      parts.find((part) => part.dataset.part === 'mark') ??
      parts[0]
    )?.focus({ preventScroll: true });
  }
  refresh();
  return { el, refresh };
}
