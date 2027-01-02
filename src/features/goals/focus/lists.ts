// «Цели»: an editorial list with one progress line per goal. «Желания»: a capture line and a light list.
import type { GoalItem } from '../../../../shared/types';
import { dirIcon, hue } from '../palette';
import {
  S,
  TEXT_MAX,
  addGoal,
  addWish,
  hasRoom,
  dirName,
  goalActions,
  hasGoal,
  id,
  removeWish,
  renameWish,
  setGoal,
  tr,
  wishToGoal,
} from '../model';
import {
  activeElement,
  fitHeight,
  getFrame,
  h,
  icon,
  observeSize,
  pick,
  reducedMotion,
} from '../dom';
import type { LookHost } from '../look';
import type { Target } from './editor';
import { byDeadline, isSoon } from '../due';
import { duePart } from '../due-part';
import { getToday } from '../habits';
import { flipList, play } from './ui';

/** `onAdd` returns false when nothing was added: then the text stays in the line. */
function captureLine(label: string, onAdd: (text: string) => boolean, extra?: HTMLElement) {
  const input = h('input', {
    maxlength: TEXT_MAX,
    placeholder: label,
    'aria-label': label,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const form = h(
    'form',
    {
      class: 'capture',
      onsubmit: (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) {
          input.focus();
          return;
        }
        if (!onAdd(text)) {
          input.select();
          return;
        }
        input.value = '';
        form.classList.remove('has-text');
      },
    },
    input,
    extra,
    h(
      'button',
      { type: 'submit', class: 'primary round', 'aria-label': tr('Добавить') },
      icon('plus'),
    ),
  );
  input.oninput = () => form.classList.toggle('has-text', Boolean(input.value.trim()));
  return { form, input };
}
const dirButtons = (
  onPick: (d: number) => void,
  attrs: (d: number) => Record<string, unknown> = () => ({}),
) =>
  S.dirs.map((_, d) =>
    h(
      'button',
      {
        type: 'button',
        style: `--c:${hue(d)}`,
        'aria-label': dirName(d),
        title: dirName(d),
        onclick: () => onPick(d),
        ...attrs(d),
      },
      icon(dirIcon(d)),
    ),
  );
/** One line of text that wraps instead of being cut. */
function textField(
  cls: string,
  value: () => string,
  commit: (text: string) => void,
): HTMLTextAreaElement {
  let before = '';
  const field = h('textarea', {
    rows: 1,
    maxlength: TEXT_MAX,
    class: cls,
    'aria-label': tr('Название'),
    spellcheck: 'false',
  });
  field.onfocus = () => (before = field.value);
  field.oninput = () => fitHeight(field);
  field.onblur = () => {
    const next = field.value.trim().replace(/\s+/g, ' ');
    if (field.value !== before && next && next !== value()) commit(next);
    field.value = value();
    fitHeight(field);
  };
  field.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      field.value = value();
    }
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    field.blur();
  };
  return field;
}
const fitAll = (list: HTMLElement) => list.querySelectorAll('textarea').forEach(fitHeight);
/** Rows stay in place while the data changes: a rebuilt row would lose the focus and the next click. */
function reconcile<T>(
  list: HTMLElement,
  items: T[],
  keyOf: (item: T) => string,
  make: (item: T) => HTMLElement,
  update: (row: HTMLElement, item: T) => void,
): void {
  const keys = new Set(items.map(keyOf));
  const rows = new Map<string, HTMLElement>();
  for (const row of [...list.children] as HTMLElement[]) {
    const key = row.dataset.key ?? '';
    if (keys.has(key)) rows.set(key, row);
    else row.remove();
  }
  items.forEach((item, i) => {
    const row = rows.get(keyOf(item)) ?? make(item);
    update(row, item);
    if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
  });
}
/** Something like this is in the list already: show where. */
function pointAt(list: HTMLElement, key: string): void {
  const row = ([...list.children] as HTMLElement[]).find((li) => li.dataset.key === key);
  if (!row) return;
  row.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  play(row, [{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 620 });
}
const enterRows = (list: HTMLElement) =>
  [...list.children].forEach((li, i) =>
    play(
      li,
      [
        { opacity: 0, transform: 'translateY(16px)' },
        { opacity: 1, transform: 'none' },
      ],
      { delay: 60 + i * 55 },
    ),
  );

interface GoalsOptions {
  openEditor: (target: Target, anchor: Element) => void;
}
export function createGoals({ openEditor }: GoalsOptions) {
  let chosen = 0;
  const picks = dirButtons(
    (d) => {
      chosen = d;
      syncPicks();
      line.input.focus();
    },
    () => ({ role: 'radio' }),
  );
  const chooser = h(
    'div',
    { class: 'capture-dirs', role: 'radiogroup', 'aria-label': tr('Направление') },
    picks,
  );
  const line = captureLine(
    tr('Новая цель'),
    (text) => addGoal(text, chosen) || (pointAt(list, id(text)), false),
    chooser,
  );
  const list = h('ol', { class: 'goals' }),
    empty = h('p', { class: 'empty' }, tr('Пока пусто'));
  const el = h('div', { class: 'page page--goals' }, line.form, list, empty);

  function syncPicks() {
    picks.forEach((b, d) => b.setAttribute('aria-checked', String(d === chosen)));
    line.form.style.setProperty('--c', hue(chosen));
    line.input.placeholder = `${tr('Новая цель')}: ${dirName(chosen)}`;
  }
  const dues = new WeakMap<HTMLElement, () => void>();
  const goalIn = (li: HTMLElement) => S.goals.find((g) => id(g.n) === li.dataset.key);
  function row(goal: GoalItem) {
    const now = () => goalIn(li) ?? goal;
    const range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: goal.p });
    const due = duePart(now);
    const title = textField(
      'goal-title',
      () => now().n,
      (text) => {
        const current = now();
        if (id(text) !== id(current.n) && hasGoal(text)) return;
        li.dataset.key = id(text);
        setGoal(current, { n: text });
      },
    );
    const li = h(
      'li',
      { class: 'goal', 'data-key': id(goal.n) },
      h(
        'button',
        {
          type: 'button',
          class: 'goal-dir',
          title: tr('Изменить'),
          onclick: (e) => openEditor({ goal: id(now().n) }, e.currentTarget),
        },
        h('span', { class: 'goal-sign' }),
        h('span', { class: 'goal-dir-name' }),
      ),
      title,
      h('b', { class: 'goal-num' }, h('span'), h('small', {}, '%')),
      h('div', { class: 'goal-line' }, h('i'), range),
      h(
        'button',
        {
          type: 'button',
          class: 'goal-acts',
          onclick: (e) => openEditor({ goal: id(now().n) }, e.currentTarget),
        },
        icon('plus'),
        h('span'),
      ),
      due.el,
    );
    dues.set(li, due.refresh);
    range.oninput = () => showProgress(li, range.valueAsNumber);
    range.onchange = () => setGoal(now(), { p: range.valueAsNumber });
    return li;
  }
  function fillRow(li: HTMLElement, goal: GoalItem) {
    const title = pick<HTMLTextAreaElement>(li, '.goal-title'),
      acts = pick(li, '.goal-acts');
    li.style.setProperty('--c', hue(goal.d));
    if (activeElement() !== title) title.value = goal.n;
    pick(li, '.goal-sign').replaceChildren(icon(dirIcon(goal.d)));
    pick(li, '.goal-dir-name').textContent = dirName(goal.d);
    pick(li, 'input').setAttribute('aria-label', `${tr('Прогресс')}: ${goal.n}`);
    const names = goalActions(goal).map((a) => a.name);
    acts.hidden = !S.acts.flat().some(Boolean);
    acts.classList.toggle('is-set', names.length > 0);
    pick(acts, 'span').textContent = names.join('  ·  ') || tr('Привязать действие');
    li.classList.toggle('is-soon', isSoon(goal, getToday()));
    dues.get(li)?.();
    setProgress(li, goal.p);
  }
  function setProgress(li: HTMLElement, value: number) {
    const range = pick<HTMLInputElement>(li, 'input');
    if (range.valueAsNumber !== value) range.value = String(value);
    showProgress(li, value);
  }
  function showProgress(li: HTMLElement, value: number) {
    li.style.setProperty('--p', String(value / 100));
    pick(li, '.goal-num span').textContent = String(value);
    li.classList.toggle('is-done', value === 100);
  }
  let drawn = '';
  function sync() {
    syncPicks();
    empty.hidden = S.goals.length > 0;
    // Progress alone never rebuilds a row, so dragging stays smooth and entrances do not replay.
    const goals = byDeadline(S.goals);
    const next = JSON.stringify([
      goals.map((g) => [g.n, g.d, g.due, g.acts, g.p >= 100]),
      S.acts,
      S.dirs,
      getToday(),
    ]);
    if (next !== drawn) {
      drawn = next;
      flipList(list, () => reconcile(list, goals, (g) => id(g.n), row, fillRow));
      fitAll(list);
      return;
    }
    goals.forEach((g, i) => setProgress(list.children[i] as HTMLElement, g.p));
  }
  observeSize(list, () => fitAll(list));
  return { el, sync, enter: () => enterRows(list) };
}

interface WishesOptions {
  /** The «Цели» switch: a wish that became a goal flies into it. */
  target: () => Element;
  arrived: () => void;
  tell: LookHost['tell'];
}
export function createWishes({ target, arrived, tell }: WishesOptions) {
  const line = captureLine(
    tr('Чего хочется?'),
    (text) => addWish(text) || (pointAt(list, id(text)), false),
  );
  const list = h('ul', { class: 'wishes' }),
    empty = h('p', { class: 'empty' }, tr('Пока пусто'));
  const el = h('div', { class: 'page page--wishes' }, line.form, list, empty);

  function toGoal(wish: string, field: HTMLElement, d: number) {
    if (!hasRoom('goals')) return;
    const frame = getFrame(),
      home = frame.getBoundingClientRect();
    const from = field.getBoundingClientRect(),
      to = target().getBoundingClientRect();
    const flyer = h(
      'div',
      { class: 'flyer', style: `left:${from.left - home.left}px;top:${from.top - home.top}px` },
      wish,
    );
    frame.append(flyer);
    const own = flyer.getBoundingClientRect();
    const dx = to.left + to.width / 2 - own.left - own.width / 2,
      dy = to.top + to.height / 2 - own.top - own.height / 2;
    const flight = play(
      flyer,
      [
        { transform: 'none', opacity: 1, filter: 'blur(0)' },
        {
          transform: `translate(${dx * 0.18}px,-14px) scale(1.03)`,
          opacity: 1,
          offset: 0.24,
          easing: 'cubic-bezier(.55,.05,.35,1)',
          filter: 'blur(0)',
        },
        { transform: `translate(${dx}px,${dy}px) scale(.3)`, opacity: 0, filter: 'blur(3px)' },
      ],
      { duration: 780, easing: 'linear', fill: 'both' },
    );
    const land = () => {
      flyer.remove();
      arrived();
    };
    if (flight) flight.onfinish = land;
    else land();
    tell(tr('Желание стало целью'), wishToGoal(wish, d));
  }
  function row(wish: string) {
    const now = () => S.wishes.find((n) => id(n) === li.dataset.key) ?? wish;
    const input = textField('wish-text', now, (text) => {
      const old = now();
      if (id(text) !== id(old) && S.wishes.some((n) => id(n) === id(text))) return;
      li.dataset.key = id(text);
      renameWish(old, text);
    });
    const choose = h(
      'div',
      { class: 'wish-dirs', role: 'group', 'aria-label': tr('Направление') },
      S.dirs.map((_, d) =>
        h(
          'button',
          {
            type: 'button',
            class: 'pick',
            style: `--c:${hue(d)}`,
            onclick: (e) => {
              toGoal(now(), input, d);
              if (e.detail === 0) line.input.focus(); // the pressed button is gone
            },
          },
          icon(dirIcon(d)),
          h('span'),
        ),
      ),
    );
    choose.hidden = true;
    const open = h(
      'button',
      {
        type: 'button',
        class: 'wish-go glass',
        'aria-expanded': 'false',
        onclick: () => {
          choose.hidden = !choose.hidden;
          open.setAttribute('aria-expanded', String(!choose.hidden));
          if (!choose.hidden)
            play(
              choose,
              [
                { opacity: 0, transform: 'translateY(-6px)' },
                { opacity: 1, transform: 'none' },
              ],
              { duration: 260 },
            );
        },
      },
      h('span', {}, tr('Сделать целью')),
      icon('next'),
    );
    const li = h(
      'li',
      { 'data-key': id(wish) },
      icon('star'),
      input,
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn wish-remove',
          onclick: (e) => {
            tell(tr('Желание удалено'), removeWish(now()));
            if (e.detail === 0) line.input.focus();
          },
        },
        icon('close'),
      ),
      open,
      choose,
    );
    return li;
  }
  function fillRow(li: HTMLElement, wish: string) {
    const input = pick<HTMLTextAreaElement>(li, '.wish-text');
    if (activeElement() !== input) input.value = wish;
    pick(li, '.wish-remove').setAttribute('aria-label', `${tr('Удалить')}: ${wish}`);
    li.querySelectorAll('.pick span').forEach((name, d) => (name.textContent = dirName(d)));
  }
  let drawn = '';
  function sync() {
    empty.hidden = S.wishes.length > 0;
    const next = JSON.stringify([S.wishes, S.dirs]);
    if (next === drawn) return;
    drawn = next;
    flipList(list, () => reconcile(list, S.wishes, id, row, fillRow));
    fitAll(list);
  }
  observeSize(list, () => fitAll(list));
  return { el, sync, enter: () => enterRows(list) };
}
