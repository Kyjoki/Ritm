// The deadline of a goal, the same in both looks: a date that opens the calendar of the device.
import type { GoalItem } from '../../../shared/types';
import { getLanguage } from '../../lib/i18n';
import { formatDate } from '../../lib/date';
import { daysBetween } from './due';
import { getToday } from './habits';
import { activeElement, h, icon } from './dom';
import { setDue, tr } from './model';
import { dayWord } from './words';

/** A year being typed digit by digit is a valid date too, such as 0002. */
const FIRST_YEAR = '2000';

export function dueText(due: string): string {
  const today = getToday() || due;
  const year = due.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric';
  const date = formatDate(due, { day: 'numeric', month: 'short', year }, getLanguage());
  const left = daysBetween(today, due);
  if (left < 0) return `${date} · ${tr('срок прошёл')}`;
  return `${date} · ${left ? dayWord(left) : tr('сегодня')}`;
}

/** Empty until the first `refresh`: the row that owns it has to be built before its goal is read. */
export function duePart(goal: () => GoalItem): { el: HTMLElement; refresh: () => void } {
  const text = h('span', { class: 'due-text' });
  const input = h('input', {
    type: 'date',
    min: `${FIRST_YEAR}-01-01`,
    max: '2099-12-31',
    'aria-label': tr('Срок'),
  });
  const clear = h(
    'button',
    {
      type: 'button',
      class: 'due-clear',
      'aria-label': tr('Убрать срок'),
      title: tr('Убрать срок'),
      onclick: () => {
        setDue(goal(), null);
        input.focus();
      },
    },
    icon('close'),
  );
  const el = h('div', { class: 'due' }, h('label', {}, icon('calendar'), text, input), clear);
  input.onclick = () => {
    try {
      input.showPicker();
    } catch {
      // Without a picker the date is typed into the field.
    }
  };
  input.onchange = () => {
    if (!input.value) setDue(goal(), null);
    else if (input.value >= FIRST_YEAR) setDue(goal(), input.value);
  };
  const refresh = () => {
    const { due } = goal();
    if (activeElement() !== input || input.value >= FIRST_YEAR) input.value = due ?? '';
    text.textContent = due ? dueText(due) : tr('Добавить срок');
    el.classList.toggle('is-set', Boolean(due));
    el.classList.toggle(
      'is-late',
      Boolean(due && goal().p < 100 && getToday() && due < getToday()),
    );
    clear.hidden = !due;
  };
  return { el, refresh };
}
