// Goals and wishes as readable lists next to the same bodies in space.
import { DIR_ICONS, HUES } from '../palette';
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
  removeGoal,
  removeWish,
  renameWish,
  setGoal,
  tr,
  wishToGoal,
} from '../model';
import { activeElement, h, icon, pick } from '../dom';
import { byDeadline, isSoon } from '../due';
import { duePart, dueText } from '../due-part';
import { getToday } from '../habits';
import { goalTies } from '../tie-part';
import {
  actionRow,
  addField,
  bead,
  bodyKey,
  dirPicker,
  iconButton,
  keyed,
  setIcon,
  tieDrawer,
  titleField,
  type Go,
  type Part,
  type Tell,
} from './parts';
import type { PanelView } from './panel';
import type { Scene } from './scene';

const head = (name: string) => h('header', { class: 'list-head' }, h('h2', {}, name), h('b'));
const emptyNote = () => h('p', { class: 'empty' }, tr('Пока пусто'));
const goalOf = (key: string | null) => S.goals.find((g) => bodyKey('g', g.n) === key);

/** Opened goal: name, progress, direction and the actions that lead to it. */
function goalDetails(key: string, go: Go, tell: Tell, renamed: (next: string) => void): Part {
  const first = goalOf(key)!;
  const now = () => goalOf(key) ?? first;
  const title = titleField(
    () => now().n,
    (text) => {
      if (!text || (id(text) !== id(now().n) && hasGoal(text))) return;
      const next = bodyKey('g', text),
        goal = now();
      if (next !== key) renamed(next);
      setGoal(goal, { n: text });
      if (next !== key) go(next);
    },
    TEXT_MAX,
  );
  const dirs = dirPicker(
    (d) => now().d === d,
    (d) => setGoal(now(), { d }),
  );
  const due = duePart(now);
  const progress = h('input', {
    type: 'range',
    class: 'progress',
    min: 0,
    max: 100,
    'aria-label': tr('Прогресс'),
  });
  progress.oninput = () => {
    const card = progress.closest<HTMLElement>('.goal');
    if (!card) return;
    card.style.setProperty('--p', String(progress.valueAsNumber / 100));
    pick(card, '.goal-num').textContent = `${progress.value}%`;
  };
  progress.onchange = () => setGoal(now(), { p: progress.valueAsNumber });
  const rows = h('div', { class: 'rows' });
  const feeds = h('h3', {}, tr('Что помогает'));
  const ties = tieDrawer(
    tr('Привязать действие'),
    goalTies(() => id(now().n)),
  );
  const refresh = () => {
    title.refresh();
    dirs.refresh();
    due.refresh();
    if (activeElement() !== progress || !progress.matches(':active'))
      progress.value = String(now().p);
    const helpers = goalActions(now());
    feeds.style.visibility = helpers.length ? '' : 'hidden';
    ties.refresh();
    keyed(rows, helpers, (a) => a.id, ...actionRow((k) => go(k, 'graph')));
  };
  refresh();
  const remove = iconButton('trash', tr('Удалить'), () => {
    const undo = removeGoal(now());
    go(null);
    tell(tr('Цель удалена'), undo);
  });
  return {
    el: h(
      'div',
      { class: 'details' },
      h(
        'div',
        { class: 'details-in' },
        title.el,
        progress,
        due.el,
        dirs.el,
        h('div', { class: 'details-head' }, feeds, remove),
        rows,
        ties.el,
      ),
    ),
    refresh,
  };
}

export function goalsView({
  go,
  tell,
  sel,
}: {
  go: Go;
  tell: Tell;
  sel: string | null;
}): PanelView {
  let open = sel;
  const top = head(tr('Цели')),
    list = h('div', { class: 'cards' }),
    empty = emptyNote();
  const views = new WeakMap<HTMLElement, Part>();
  const makeCard = (g: { key: string; d: number }) =>
    h(
      'article',
      { class: 'goal' },
      h(
        'button',
        { type: 'button', class: 'row goal-row', onclick: () => go(open === g.key ? null : g.key) },
        bead(g.d),
        h('span', { class: 'row-text' }, h('span', { class: 'row-name' }), h('small')),
        h('b', { class: 'goal-num' }),
        icon('arrow'),
      ),
      h('i', { class: 'goal-line', 'aria-hidden': 'true' }),
    );
  function refresh() {
    pick(top, 'b').textContent = String(S.goals.length);
    empty.hidden = S.goals.length > 0;
    keyed(
      list,
      byDeadline(S.goals).map((g) => ({ ...g, key: bodyKey('g', g.n) })),
      (g) => g.key,
      makeCard,
      (el, g) => {
        const mark = pick(el, '.bead');
        el.style.setProperty('--c', HUES[g.d]);
        mark.style.setProperty('--c', HUES[g.d]);
        setIcon(mark, DIR_ICONS[g.d]);
        pick(el, '.row-name').textContent = g.n;
        pick(el, '.goal-row small').textContent = [dirName(g.d), g.due && dueText(g.due)]
          .filter(Boolean)
          .join(' · ');
        pick(el, '.goal-num').textContent = `${g.p}%`;
        el.style.setProperty('--p', String(g.p / 100));
        const isOpen = open === g.key,
          old = views.get(el);
        el.classList.toggle('is-open', isOpen);
        el.classList.toggle('is-soon', isSoon(g, getToday()));
        pick(el, '.goal-row').setAttribute('aria-expanded', String(isOpen));
        if (isOpen && !old) {
          const details = goalDetails(g.key, go, tell, (next) => (open = next));
          views.set(el, details);
          el.append(details.el);
        } else if (!isOpen && old) {
          old.el.remove();
          views.delete(el);
        } else old?.refresh();
      },
    );
  }
  const add = addField(tr('Новая цель'), TEXT_MAX, (text) => {
    const added = addGoal(text, goalOf(open)?.d ?? 0);
    if (hasGoal(text)) go(bodyKey('g', text)); // the same goal is opened, not added twice
    return added;
  });
  refresh();
  return {
    el: [top, add, list, empty],
    refresh,
    select(key) {
      open = key;
      refresh();
      list.querySelector('.is-open')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
  };
}

export function wishesView({
  go,
  tell,
  scene,
  sel,
}: {
  go: Go;
  tell: Tell;
  scene: Scene;
  sel: string | null;
}): PanelView {
  let chosen = sel;
  const names = new WeakMap<HTMLElement, Part>();
  const top = head(tr('Желания')),
    list = h('div', { class: 'cards' }),
    empty = emptyNote();
  const makeRow = (wish: { n: string }) => {
    const text = () => S.wishes.find((n) => id(n) === id(wish.n)) ?? wish.n;
    const choose = dirPicker(
      () => false,
      (d) => {
        const n = text();
        if (!hasRoom('goals')) return;
        scene.rememberWish(n);
        const undo = wishToGoal(n, d);
        tell(tr('Желание стало целью'), undo);
      },
    );
    choose.el.hidden = true;
    const toGoal = h(
      'button',
      {
        type: 'button',
        class: 'primary',
        'aria-expanded': 'false',
        onclick: () => {
          choose.el.hidden = !choose.el.hidden;
          toGoal.setAttribute('aria-expanded', String(!choose.el.hidden));
          if (!choose.el.hidden) choose.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        },
      },
      icon('target'),
      tr('Сделать целью'),
    );
    const name = titleField(
      text,
      (next) => {
        const old = text();
        if (!next || (id(next) !== id(old) && S.wishes.some((n) => id(n) === id(next)))) return;
        const isOpen = chosen === bodyKey('w', old);
        renameWish(old, next);
        if (isOpen) go(bodyKey('w', next));
      },
      TEXT_MAX,
    );
    const el = h(
      'article',
      { class: 'wish-row' },
      h('span', { class: 'bead bead-wish', 'aria-hidden': 'true' }, icon('star')),
      name.el,
      h(
        'div',
        { class: 'wish-actions' },
        toGoal,
        iconButton('trash', tr('Удалить'), () => tell(tr('Желание удалено'), removeWish(text()))),
      ),
      choose.el,
    );
    names.set(el, name);
    return el;
  };
  function refresh() {
    pick(top, 'b').textContent = String(S.wishes.length);
    empty.hidden = S.wishes.length > 0;
    keyed(
      list,
      S.wishes.map((n) => ({ n })),
      (x) => id(x.n),
      makeRow,
      (el, x) => {
        names.get(el)?.refresh();
        el.classList.toggle('is-chosen', chosen === bodyKey('w', x.n));
      },
    );
  }
  function select(key: string | null) {
    chosen = key;
    refresh();
    list.querySelector('.is-chosen')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  const add = addField(tr('Чего хочется?'), TEXT_MAX, (text) => {
    const added = addWish(text);
    if (!added && S.wishes.some((n) => id(n) === id(text))) go(bodyKey('w', text));
    return added;
  });
  refresh();
  return { el: [top, add, list, empty], refresh, select };
}
