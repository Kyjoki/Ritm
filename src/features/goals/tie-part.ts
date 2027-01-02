// What an action leads to: a list of switches between actions and goals, the same in both looks.
import { HUES } from './palette';
import { S, findAction, goalsOf, id, toggleGoalAction, tr, actionList } from './model';
import { byDeadline } from './due';
import { h, icon, pick } from './dom';

interface Option {
  key: string;
  text: string;
  d: number;
  on: boolean;
  /** Of the same direction; the rest waits behind «Все действия» or «Все цели». */
  near: boolean;
}
export interface TiePart {
  el: HTMLElement;
  refresh: () => void;
}

function tiePart(options: () => Option[], toggle: (key: string) => void, all: string): TiePart {
  const list = h('div', { class: 'ties-list' });
  const buttons = new Map<string, HTMLElement>();
  let open = false;
  const more = h(
    'button',
    {
      type: 'button',
      class: 'ties-more',
      onclick: () => {
        open = true;
        const before = new Set(list.children);
        refresh();
        const added = [...list.children].find((button) => !before.has(button));
        (added as HTMLElement | undefined)?.focus();
      },
    },
    all,
  );
  const make = (key: string) =>
    h(
      'button',
      { type: 'button', class: 'tie', onclick: () => toggle(key) },
      h('i', { 'aria-hidden': 'true' }, icon('done')),
      h('span'),
    );
  const shown = new Set<string>();
  function refresh() {
    const now = options();
    const hasNear = now.some((option) => option.near || option.on);
    const visible = now.filter((o) => {
      // A switch that was just turned off stays where it was.
      if (open || !hasNear || o.near || o.on) shown.add(o.key);
      return shown.has(o.key);
    });
    const rows = visible.map((option) => {
      const button = buttons.get(option.key) ?? make(option.key);
      buttons.set(option.key, button);
      button.style.setProperty('--c', HUES[option.d]);
      button.setAttribute('aria-pressed', String(option.on));
      pick(button, 'span').textContent = option.text;
      return button;
    });
    rows.forEach((button, i) => {
      if (list.children[i] !== button) list.insertBefore(button, list.children[i] ?? null);
    });
    [...list.children].slice(rows.length).forEach((button) => button.remove());
    more.hidden = visible.length === now.length;
  }
  refresh();
  return { el: h('div', { class: 'ties' }, list, more), refresh };
}

/** Actions that can lead to this goal. */
export function goalTies(goalKey: () => string): TiePart {
  const goal = () => S.goals.find((g) => id(g.n) === goalKey());
  return tiePart(
    () => {
      const now = goal();
      if (!now) return [];
      return actionList()
        .map((a) => ({
          key: a.id,
          text: a.name,
          d: a.home,
          on: Boolean(now.acts?.includes(a.id)),
          near: a.dirs.includes(now.d),
        }))
        .toSorted((a, b) => Number(b.near) - Number(a.near));
    },
    (key) => {
      const now = goal();
      if (now) toggleGoalAction(now, key);
    },
    tr('Все действия'),
  );
}

/** Goals this action can lead to. */
export function actionTies(actionKey: () => string): TiePart {
  return tiePart(
    () => {
      const action = findAction(actionKey());
      if (!action) return [];
      const tied = new Set(goalsOf(action.id));
      return byDeadline(S.goals)
        .map((g) => ({
          key: id(g.n),
          text: g.n,
          d: g.d,
          on: tied.has(g),
          near: action.dirs.includes(g.d),
        }))
        .toSorted((a, b) => Number(b.near) - Number(a.near));
    },
    (key) => {
      const goal = S.goals.find((g) => id(g.n) === key);
      if (goal) toggleGoalAction(goal, actionKey());
    },
    tr('Все цели'),
  );
}
