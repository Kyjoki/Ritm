// Light popup for an action, a direction, the centre goal or a goal. Every change is saved at once.
import { dirIcon, hue } from '../palette';
import {
  NAME_MAX,
  S,
  TEXT_MAX,
  dirName,
  findAction,
  hasGoal,
  id,
  isIn,
  onChange,
  removeAction,
  removeGoal,
  renameAction,
  renameDir,
  setGoal,
  toggleLink,
  tr,
} from '../model';
import { habitPart } from '../habit-part';
import { onHabits } from '../habits';
import { actionTies, goalTies, type TiePart } from '../tie-part';
import { fitHeight, getFrame, h, icon, isPhone, observeSize, signal } from '../dom';
import type { LookHost } from '../look';
import { play } from './ui';

const WIDTH = 348,
  GAP = 12;
export type Target = { dir: number } | { action: string } | { goal: string };
export interface Anchor {
  getBoundingClientRect: () => DOMRect;
}
interface EditorOptions {
  tell: LookHost['tell'];
  renamed: (from: string, to: string) => void;
}
type Choices = HTMLElement | null;

function position(dialog: HTMLElement, anchor: DOMRect) {
  if (isPhone()) return;
  const a = anchor,
    height = dialog.offsetHeight;
  const right = a.right + GAP + WIDTH < innerWidth - GAP;
  const left = right ? a.right + GAP : Math.max(GAP, a.left - GAP - WIDTH);
  const top = Math.max(GAP, Math.min(innerHeight - height - GAP, a.top - 24));
  dialog.style.left = `${left}px`;
  dialog.style.top = `${top}px`;
  dialog.style.transformOrigin = `${right ? 0 : WIDTH}px ${a.top + a.height / 2 - top}px`;
}
const dirButton = (d: number, on: boolean, onclick: (button: HTMLElement) => void) =>
  h(
    'button',
    {
      type: 'button',
      class: 'pick pick--dir',
      style: `--c:${hue(d)}`,
      'aria-pressed': String(on),
      onclick: (e) => onclick(e.currentTarget),
    },
    icon(dirIcon(d)),
    dirName(d),
  );
const picks = (title: string, buttons: HTMLElement[]) =>
  h('div', {}, h('h3', {}, title), h('div', { class: 'picks' }, buttons));
const allDirs = () => S.dirs.map((_, d) => d);

interface Subject {
  text: string;
  color: string;
  max: number;
  commit: (text: string) => void;
  choices: (close: () => void) => Choices;
  habit?: ReturnType<typeof habitPart>;
  ties?: { title: string; part: TiePart };
  remove?: () => void;
}
function subjectOf(target: Target, { tell, renamed }: EditorOptions): Subject | null {
  if ('dir' in target) {
    const { dir } = target;
    return {
      text: dirName(dir),
      color: hue(dir),
      max: NAME_MAX,
      commit: (text) => renameDir(dir, text),
      choices: () => null,
    };
  }
  if ('goal' in target) {
    let key = target.goal;
    const now = () => S.goals.find((g) => id(g.n) === key);
    const goal = now();
    if (!goal) return null;
    return {
      text: goal.n,
      color: hue(goal.d),
      max: TEXT_MAX,
      commit(text) {
        const current = now();
        if (!current || text === current.n || (id(text) !== key && hasGoal(text))) return;
        setGoal(current, { n: text });
        key = id(text);
      },
      choices: (close) =>
        picks(
          tr('Направление'),
          allDirs().map((d) =>
            dirButton(d, d === goal.d, () => {
              const current = now();
              if (current) setGoal(current, { d });
              close();
            }),
          ),
        ),
      ties: { title: tr('Что помогает'), part: goalTies(() => key) },
      remove() {
        const current = now();
        if (current) tell(tr('Цель удалена'), removeGoal(current));
      },
    };
  }
  let key = target.action;
  const action = findAction(key);
  if (!action) return null;
  return {
    text: action.name,
    color: hue(action.home),
    max: NAME_MAX,
    commit(text) {
      if (id(text) !== key) renamed(`a:${key}`, `a:${id(text)}`);
      const before = key;
      key = id(text); // the card is redrawn during the change and must already know the new name
      key = renameAction(before, text);
    },
    choices: () =>
      picks(
        tr('Ещё влияет на'),
        allDirs()
          .filter((d) => !isIn(d, key))
          .map((d) =>
            dirButton(d, action.dirs.includes(d), (button) => {
              const current = findAction(key);
              if (!current) return;
              toggleLink(current, d);
              button.setAttribute('aria-pressed', String(!!findAction(key)?.dirs.includes(d)));
            }),
          ),
      ),
    habit: habitPart(() => key),
    ties: { title: tr('Цели'), part: actionTies(() => key) },
    remove: () => tell(tr('Действие удалено'), removeAction(key)),
  };
}

export function openEditor(target: Target, anchor: Anchor, options: EditorOptions): void {
  const subject = subjectOf(target, options);
  if (!subject) return;
  const dialog = h('dialog', {
    class: 'editor glass',
    style: `--c:${subject.color}`,
    'aria-label': subject.text,
  });
  const input = h('textarea', {
    rows: 1,
    maxlength: subject.max,
    'aria-label': tr('Название'),
    autocomplete: 'off',
    spellcheck: 'false',
  });
  input.value = subject.text;
  input.oninput = () => fitHeight(input);
  let leaving = false,
    known = subject.text;
  const commit = () => {
    const text = input.value.trim().replace(/\s+/g, ' ');
    // An untouched name must not bring back text that changed elsewhere meanwhile.
    if (!text || text === known) return;
    known = text;
    subject.commit(text);
  };
  const close = () => {
    if (leaving) return;
    leaving = true;
    const fade = play(
      dialog,
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'scale(.97)' },
      ],
      { duration: 140, fill: 'forwards' },
    );
    if (fade) fade.onfinish = () => dialog.close();
    else dialog.close();
  };
  const { habit, ties } = subject;
  const stops = [
    ...(habit ? [onHabits(habit.refresh), onChange(habit.refresh)] : []),
    ...(ties ? [onChange(ties.part.refresh)] : []),
  ];
  let stopSize = () => {};
  const gone = () => {
    stopSize();
    stops.forEach((stop) => stop());
    dialog.remove();
  };
  dialog.onclose = gone;
  dialog.onpointerdown = (e) => {
    if (e.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= box.left &&
      e.clientX <= box.right &&
      e.clientY >= box.top &&
      e.clientY <= box.bottom;
    if (inside) return;
    commit();
    close();
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    input.value = known; // leaving the field must not save what was cancelled
    close();
  };
  input.onchange = commit;
  input.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    commit();
    close();
  };
  const remove = subject.remove;
  dialog.append(
    h('div', { class: 'editor-name' }, input),
    subject.habit?.el ?? '',
    ties && ties.part.el.querySelector('.tie')
      ? h('div', {}, h('h3', {}, ties.title), ties.part.el)
      : '',
    subject.choices(close) ?? '',
    h(
      'div',
      { class: 'editor-foot' },
      remove
        ? h(
            'button',
            {
              type: 'button',
              class: 'quiet danger',
              onclick: () => {
                dialog.close();
                remove();
              },
            },
            icon('trash'),
            tr('Удалить'),
          )
        : null,
      h(
        'button',
        {
          type: 'button',
          class: 'primary',
          onclick: () => {
            commit();
            close();
          },
        },
        tr('Готово'),
      ),
    ),
  );
  getFrame().append(dialog);
  signal().addEventListener('abort', gone);
  dialog.showModal();
  fitHeight(input);
  const rect = anchor.getBoundingClientRect();
  position(dialog, rect);
  if (habit || ties) stopSize = observeSize(dialog, () => position(dialog, rect));
  if (matchMedia('(pointer: coarse)').matches) input.blur();
  play(
    dialog,
    isPhone()
      ? [
          { transform: 'translateY(60px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ]
      : [
          { transform: 'scale(.9)', opacity: 0, filter: 'blur(6px)' },
          { transform: 'none', opacity: 1, filter: 'blur(0)' },
        ],
    { duration: 320 },
  );
}
