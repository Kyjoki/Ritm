// The inspector: always says something about what is in focus and edits it right there.
import type { GoalItem } from '../../../../shared/types';
import { HUES, iconFor } from '../palette';
import {
  NAME_MAX,
  S,
  SIDE,
  actionList,
  addAction,
  dirName,
  filled,
  findAction,
  freeSlot,
  goalsOf,
  isIn,
  removeAction,
  renameAction,
  renameDir,
  toggleLink,
  tr,
} from '../model';
import { activeElement, getFrame, h, icon, isPhone, pick } from '../dom';
import { byDeadline } from '../due';
import { habitPart } from '../habit-part';
import { actionTies } from '../tie-part';
import { actionsWord, linksWord } from '../words';
import {
  actionRow,
  addField,
  bead,
  bodyKey,
  dirPicker,
  iconButton,
  keyed,
  range,
  stats,
  tieDrawer,
  titleField,
  type Go,
  type Part,
  type Tell,
} from './parts';
import { goalsView, wishesView } from './lists';
import type { Scene } from './scene';
import type { Section } from '../look';

export interface PanelView {
  el: HTMLElement[];
  refresh: () => void;
  select?: (key: string | null) => void;
}
const group = (title: string, ...kids: HTMLElement[]) =>
  h('section', { class: 'group' }, h('h3', {}, title), ...kids);
const back = (label: string, onclick: () => void) =>
  h('button', { type: 'button', class: 'crumb', onclick }, icon('back'), h('span', {}, label));
const headOf = (mark: HTMLElement, title: Part, sum: Part) =>
  h('header', { class: 'head' }, mark, h('div', { class: 'head-text' }, title.el, sum.el));

/** Goals that the thing in focus leads to; hidden when there are none and nothing to tie. */
function goalGroup(go: Go, goals: () => GoalItem[], ties?: Part): Part {
  const rows = h('div', { class: 'rows' });
  const el = group(tr('Цели'), rows, ...(ties ? [ties.el] : []));
  const refresh = () => {
    const list = byDeadline(goals());
    ties?.refresh();
    el.hidden = !list.length && (!ties || ties.el.hidden);
    keyed(
      rows,
      list,
      (g) => bodyKey('g', g.n),
      () =>
        h(
          'button',
          {
            type: 'button',
            class: 'row goal-link',
            onclick: (e) => go(e.currentTarget.dataset.k ?? null, 'goals'),
          },
          icon('target'),
          h('span', { class: 'row-name' }),
          icon('arrow'),
        ),
      (row, g) => {
        row.style.setProperty('--c', HUES[g.d]);
        pick(row, '.row-name').textContent = g.n;
      },
    );
  };
  refresh();
  return { el, refresh };
}

function overview(go: Go): PanelView {
  const title = titleField(
    () => dirName(-1),
    (v) => renameDir(-1, v),
  );
  const sum = stats([
    { count: () => actionList().length, word: actionsWord },
    { count: () => actionList().reduce((n, a) => n + a.dirs.length, 0), word: linksWord },
  ]);
  const list = h('div', { class: 'rows' });
  const fill = () =>
    keyed(
      list,
      range(SIDE),
      (d) => d,
      (d) =>
        h(
          'button',
          {
            type: 'button',
            class: 'row dir-row',
            style: `--c:${HUES[d]}`,
            onclick: () => go(`d:${d}`),
          },
          bead(d),
          h('span', { class: 'row-name' }),
          h(
            'span',
            { class: 'meter', 'aria-hidden': 'true' },
            range(SIDE).map(() => h('i')),
          ),
          h('b', { class: 'row-count' }),
        ),
      (el, d) => {
        pick(el, '.row-name').textContent = dirName(d);
        [...pick(el, '.meter').children].forEach((seg, s) =>
          seg.classList.toggle('is-on', s < filled(d)),
        );
        pick(el, '.row-count').textContent = String(filled(d));
      },
    );
  const goals = goalGroup(go, () => S.goals);
  fill();
  return {
    el: [
      headOf(
        h('span', { class: 'bead bead-core', 'aria-hidden': 'true' }, icon('star')),
        title,
        sum,
      ),
      list,
      goals.el,
    ],
    refresh() {
      [title, sum, goals].forEach((x) => x.refresh());
      fill();
    },
  };
}

function direction(d: number, go: Go): PanelView {
  const title = titleField(
    () => dirName(d),
    (v) => renameDir(d, v),
  );
  const linked = () => actionList().filter((a) => a.dirs.includes(d));
  const sum = stats([
    { count: () => filled(d), word: actionsWord },
    { count: () => linked().length, word: linksWord },
  ]);
  const own = h('div', { class: 'rows' }),
    foreign = h('div', { class: 'rows' });
  const add = addField(tr('Новое действие'), NAME_MAX, (v) => addAction(d, freeSlot(d), v));
  const goals = goalGroup(go, () => S.goals.filter((g) => g.d === d));
  const shared = group(tr('Общие действия'), foreign);
  const fill = () => {
    const [make, update] = actionRow(go);
    keyed(
      own,
      linked().filter((a) => isIn(d, a.id)),
      (a) => a.id,
      make,
      update,
    );
    const others = linked().filter((a) => !isIn(d, a.id));
    keyed(foreign, others, (a) => a.id, make, update);
    shared.hidden = !others.length;
    add.hidden = freeSlot(d) < 0;
  };
  fill();
  return {
    el: [
      back(tr('Вся карта'), () => go(null)),
      headOf(bead(d, 'bead-big'), title, sum),
      own,
      add,
      shared,
      goals.el,
    ],
    refresh() {
      [title, sum, goals].forEach((x) => x.refresh());
      fill();
    },
  };
}

function action(key: string, go: Go, tell: Tell): PanelView | null {
  const first = findAction(key);
  if (!first) return null;
  const now = () => findAction(key) ?? first;
  const title = titleField(
    () => now().name,
    (v) => {
      const next = renameAction(key, v);
      if (next !== key) go(`a:${next}`);
    },
  );
  const sphere = h(
    'span',
    { class: 'bead bead-big', style: `--c:${HUES[first.home]}`, 'aria-hidden': 'true' },
    icon(iconFor(first.name, first.home)),
  );
  const dirs = dirPicker(
    (d) => now().dirs.includes(d),
    (d) => toggleLink(now(), d),
    (d) => d === now().home,
  );
  const sum = stats([{ count: () => now().dirs.length, word: linksWord }]);
  const remove = iconButton('trash', tr('Удалить'), () => {
    const home = now().home;
    const undo = removeAction(key);
    go(`d:${home}`);
    tell(tr('Действие удалено'), undo);
  });
  const goals = goalGroup(
    go,
    () => goalsOf(key),
    tieDrawer(
      tr('Привязать к цели'),
      actionTies(() => key),
    ),
  );
  const habit = habitPart(() => key);
  habit.el.classList.add('group');
  habit.el.style.setProperty('--c', HUES[first.home]);
  return {
    el: [
      h(
        'div',
        { class: 'crumbs' },
        back(dirName(first.home), () => go(`d:${now().home}`)),
        remove,
      ),
      headOf(sphere, title, sum),
      habit.el,
      group(tr('На что влияет'), dirs.el),
      goals.el,
    ],
    refresh: () => [title, dirs, sum, habit, goals].forEach((x) => x.refresh()),
  };
}

export function createPanel({
  go,
  tell,
  scene,
  onSheet,
}: {
  go: Go;
  tell: Tell;
  scene: Scene;
  onSheet: () => void;
}) {
  const body = h('div', { class: 'panel-body' });
  const handle = h(
    'button',
    {
      type: 'button',
      class: 'handle',
      'aria-label': tr('Развернуть панель'),
      onclick: () => {
        // The closed sheet shows the heading, wherever the list was scrolled to.
        if (!getFrame().classList.toggle('sheet-open')) body.scrollTop = 0;
        onSheet();
      },
    },
    h('i'),
  );
  // On a phone the closed sheet shows only the heading; a tap anywhere on it opens the rest.
  const el = h(
    'aside',
    {
      class: 'panel glass',
      onclick: () => {
        if (!isPhone() || getFrame().classList.contains('sheet-open')) return;
        getFrame().classList.add('sheet-open');
        onSheet();
      },
    },
    body,
  );
  handle.addEventListener('click', (e) => e.stopPropagation());
  el.prepend(handle);
  let view: PanelView | null = null,
    route: Section | null = null,
    selected: string | null = null;
  function build(): PanelView {
    if (route === 'goals') return goalsView({ go, tell, sel: selected });
    if (route === 'wishes') return wishesView({ go, tell, scene, sel: selected });
    const kind = selected?.[0],
      key = selected?.slice(2) ?? '';
    if (kind === 'd') return direction(Number(key), go);
    return (kind === 'a' ? action(key, go, tell) : null) ?? overview(go);
  }
  /** Keeps the keyboard in the panel when its contents change. */
  const focus = () => body.querySelector<HTMLElement>('.view')?.focus({ preventScroll: true });
  return {
    el,
    show(next: Section, sel: string | null) {
      const isMap = next === 'graph' || next === 'map',
        wasMap = route === 'graph' || route === 'map';
      if (route !== null && sel === selected && (next === route || (isMap && wasMap))) {
        route = next;
        return;
      }
      const keep = next === route && !isMap;
      const held = body.contains(activeElement());
      route = next;
      selected = sel;
      if (keep && view?.select) {
        view.select(sel);
        if (held && !body.contains(activeElement())) focus();
        return;
      }
      view = build();
      body.replaceChildren(h('div', { class: 'view', tabindex: -1 }, view.el));
      body.scrollTop = 0;
      if (held) focus();
    },
    focus,
    /** Something changed: what was in focus may be gone by now. */
    refresh: () => view?.refresh(),
  };
}
