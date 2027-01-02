// Small parts of the inspector: fields, lists that update in place, spheres and pickers.
import { DIR_ICONS, HUES, iconFor } from '../palette';
import { NAME_MAX, SIDE, dirName, id, tr, type Action } from '../model';
import { activeElement, fitHeight, h, icon, later, pick, reducedMotion } from '../dom';
import { ICONS } from '../icons';
import type { TiePart } from '../tie-part';

export type Go = (key: string | null, to?: 'graph' | 'goals' | 'wishes') => void;
export type Tell = (text: string, undo: () => void) => void;
export interface Part {
  el: HTMLElement;
  refresh: () => void;
}
export const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
export const bodyKey = (kind: string, n: string): string => `${kind}:${id(n)}`;

/** Change the path of an existing icon without replacing the element. */
export function setIcon(el: Element, name: string): void {
  const path = pick(el, 'path');
  if (path.getAttribute('d') !== ICONS[name]) path.setAttribute('d', ICONS[name]);
}
/** Small lit sphere used in lists and pickers. */
export const bead = (d: number, cls = ''): HTMLElement =>
  h(
    'span',
    { class: `bead ${cls}`, style: `--c:${HUES[d]}`, 'aria-hidden': 'true' },
    icon(DIR_ICONS[d]),
  );

/** Reconcile children by key, so that editing never rebuilds the list. */
export function keyed<T>(
  box: HTMLElement,
  items: T[],
  keyOf: (item: T) => string | number,
  make: (item: T) => HTMLElement,
  update: (el: HTMLElement, item: T) => void,
): void {
  const old = new Map(
    [...box.children].map((e) => [(e as HTMLElement).dataset.k, e as HTMLElement]),
  );
  items.forEach((item, i) => {
    const key = String(keyOf(item));
    let el = old.get(key);
    if (el) old.delete(key);
    else {
      el = make(item);
      el.dataset.k = key;
      if (box.dataset.live) el.classList.add('fresh');
    }
    update(el, item);
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] ?? null);
  });
  old.forEach((el) => el.remove());
  box.dataset.live = '1';
}

/** A title that is also a field: looks like a heading, edits on click. */
export function titleField(
  value: () => string,
  commit: (text: string) => void,
  max = NAME_MAX,
): Part {
  let cancelled = false,
    before = '';
  const text = () => field.value.trim().replace(/\s+/g, ' ');
  const field: HTMLTextAreaElement = h('textarea', {
    rows: 1,
    class: 'title-field',
    'aria-label': tr('Название'),
    maxlength: max,
    spellcheck: 'false',
    onfocus: () => (before = field.value),
    onblur: () => {
      // An untouched field must not bring back text that changed elsewhere meanwhile.
      if (!cancelled && field.value !== before && text() !== value()) commit(text());
      cancelled = false;
      field.value = value();
      fitHeight(field);
    },
    oninput: () => fitHeight(field),
    onkeydown: (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        field.blur();
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        cancelled = true;
        field.blur();
      }
    },
  });
  field.value = value();
  later(() => fitHeight(field), 0);
  return {
    el: field,
    refresh: () => {
      if (activeElement() === field) return;
      field.value = value();
      fitHeight(field);
    },
  };
}
/** `onAdd` returns false when nothing was added: then the text stays in the field. */
export function addField(
  label: string,
  max: number,
  onAdd: (text: string) => boolean,
): HTMLElement {
  const field = h('input', { 'aria-label': label, placeholder: label, maxlength: max });
  return h(
    'form',
    {
      class: 'add-field',
      onsubmit: (e) => {
        e.preventDefault();
        const text = field.value.trim();
        if (!text) field.focus();
        else if (onAdd(text)) field.value = '';
        else field.select();
      },
    },
    field,
    h(
      'button',
      { class: 'add-button', 'aria-label': tr('Добавить'), title: tr('Добавить') },
      icon('plus'),
    ),
  );
}
/** Eight spheres to pick directions from. */
export function dirPicker(
  isOn: (d: number) => boolean,
  onPick: (d: number) => void,
  isLocked: (d: number) => boolean = () => false,
): Part {
  const items = range(SIDE).map((d) =>
    h(
      'button',
      { type: 'button', class: 'pick', style: `--c:${HUES[d]}`, onclick: () => onPick(d) },
      bead(d),
      h('span', {}, dirName(d)),
    ),
  );
  const refresh = () =>
    items.forEach((el, d) => {
      el.setAttribute('aria-pressed', String(isOn(d)));
      el.disabled = isLocked(d);
    });
  refresh();
  return { el: h('div', { class: 'picks' }, items), refresh };
}
export const iconButton = (name: string, label: string, onclick: () => void): HTMLElement =>
  h(
    'button',
    { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick },
    icon(name),
  );

/** The switches between actions and goals, behind one button; hidden while there is nothing to tie. */
export function tieDrawer(label: string, ties: TiePart): Part {
  ties.el.hidden = true;
  const button = h(
    'button',
    {
      type: 'button',
      class: 'ties-open',
      'aria-expanded': 'false',
      onclick: () => {
        ties.el.hidden = !ties.el.hidden;
        button.setAttribute('aria-expanded', String(!ties.el.hidden));
      },
    },
    icon('plus'),
    label,
  );
  const el = h('div', {}, button, ties.el);
  const refresh = () => {
    ties.refresh();
    el.hidden = !ties.el.querySelector('.tie');
  };
  refresh();
  return { el, refresh };
}

/** Numbers with a word; a changed number settles with a small hop. */
export function stats(list: { count: () => number; word: (n: number) => string }[]): Part {
  const cells = list.map((x) => ({ ...x, b: h('b'), s: h('span') }));
  const refresh = () =>
    cells.forEach((c) => {
      const n = c.count();
      const old = c.b.textContent;
      c.b.textContent = String(n);
      c.s.textContent = c.word(n);
      if (old && old !== String(n) && !reducedMotion())
        c.b.animate(
          [
            { transform: `translateY(${n > Number(old) ? 7 : -7}px)`, opacity: 0.2 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1.12)' },
        );
    });
  refresh();
  return {
    el: h(
      'p',
      { class: 'stats' },
      cells.map((c) => h('span', {}, c.b, c.s)),
    ),
    refresh,
  };
}
/** Maker and updater of a row with one action, for `keyed`. */
export function actionRow(
  go: (key: string) => void,
): [(a: Action) => HTMLElement, (el: HTMLElement, a: Action) => void] {
  return [
    (a) =>
      h(
        'button',
        {
          type: 'button',
          class: 'row action-row',
          onclick: (e) => go(`a:${e.currentTarget.dataset.k}`),
        },
        icon(iconFor(a.name, a.home)),
        h('span', { class: 'row-name' }),
      ),
    (el, a) => {
      el.style.setProperty('--c', HUES[a.home]);
      pick(el, '.row-name').textContent = a.name;
      setIcon(el, iconFor(a.name, a.home));
    },
  ];
}
