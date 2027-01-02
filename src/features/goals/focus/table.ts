// «Таблица»: the whole board exists once; a camera shows one 3×3 block of it or pulls back to all nine.
import { dirIcon, hue, iconFor } from '../palette';
import {
  NAME_MAX,
  S,
  SIDE,
  actionList,
  around,
  clearSquare,
  dirName,
  filled,
  id,
  renameDir,
  setSquare,
  tr,
  type Action,
} from '../model';
import { activeElement, getFrame, h, icon, pick, reducedMotion, signal, targetOf } from '../dom';
import { byDeadline } from '../due';
import { isDoneToday } from '../habits';
import { lensFilter, play, EASE } from './ui';
import type { LookHost } from '../look';
import type { Target } from './editor';
import type { Landing } from './graph';

const place = (d: number) => (d < 0 ? 4 : d < 4 ? d : d + 1);
const sizeClass = (text: string) => (text.length > 30 ? 's' : text.length > 13 ? 'm' : 'l');

interface Cell {
  el: HTMLElement;
  iconSlot: HTMLElement;
  meta: HTMLElement;
  field?: HTMLTextAreaElement;
  label?: HTMLElement;
  more?: HTMLElement;
}
interface TableOptions {
  openEditor: (target: Target, anchor: Element) => void;
  openGoals: () => void;
  focus: number;
  onFocus: (d: number) => void;
  onZoom: () => void;
  tell: LookHost['tell'];
}
export function createTable({
  openEditor,
  openGoals,
  focus: startFocus,
  onFocus,
  onZoom,
  tell,
}: TableOptions) {
  let focus = startFocus,
    out = false;
  const cells = new Map<string, Cell>(); // `${d}:${s}` → refs; s = -1 is the middle square

  // ---- squares ----
  const cellAt = (d: number, s: number) => cells.get(`${d}:${s}`)!;
  function commit(d: number, s: number, field: HTMLTextAreaElement) {
    // An untouched field must not bring back text that changed elsewhere meanwhile.
    if (field.value !== field.dataset.base) {
      const value = field.value.trim().replace(/\s+/g, ' ');
      if (d >= 0 && s >= 0 && !value && S.acts[d][s])
        tell(tr('Действие удалено'), clearSquare(d, s));
      else if (d >= 0 && s >= 0) setSquare(d, s, value);
      else renameDir(d, value);
    }
    write(field, d >= 0 && s >= 0 ? (S.acts[d][s]?.n ?? '') : dirName(d), true);
  }
  function nextField(d: number, s: number) {
    const next = d < 0 ? undefined : cells.get(`${d}:${s + 1}`)?.field;
    if (next) {
      next.focus({ preventScroll: true });
      next.select();
    } else (activeElement() as HTMLElement | null)?.blur();
  }
  function square(d: number, s: number): HTMLElement {
    const travel = d < 0 && s >= 0;
    const middle = s < 0;
    const iconSlot = h('span', { class: 'sq-icon' });
    const meta = h('span', { class: 'sq-meta' });
    if (travel) {
      const label = h('span', { class: 'sq-name' });
      const el = h(
        'button',
        {
          type: 'button',
          class: 'sq sq--travel',
          style: `--c:${hue(s)}`,
          onclick: () => setFocus(s),
        },
        iconSlot,
        label,
        meta,
      );
      cells.set(`${d}:${s}`, { el, label, iconSlot, meta });
      return el;
    }
    const field = h('textarea', {
      rows: 1,
      maxlength: NAME_MAX,
      class: 'sq-name',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    field.onfocus = () => (field.dataset.base = field.value);
    field.onblur = () => commit(d, s, field);
    field.oninput = () => grow(field);
    field.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        nextField(d, s);
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        field.value = d >= 0 && s >= 0 ? (S.acts[d][s]?.n ?? '') : dirName(d);
        field.blur();
      }
    };
    const more = middle
      ? undefined
      : h(
          'button',
          {
            type: 'button',
            class: 'sq-more',
            onclick: (e) => {
              const a = S.acts[d][s];
              if (a) openEditor({ action: id(a.n) }, e.currentTarget);
            },
          },
          icon('more'),
        );
    const el = h('div', { class: middle ? 'sq sq--mid' : 'sq' }, iconSlot, field, meta, more);
    el.onclick = (e) => {
      if (!targetOf(e).closest('button,textarea')) field.focus({ preventScroll: true });
    };
    cells.set(`${d}:${s}`, { el, field, iconSlot, meta, more });
    return el;
  }
  const grow = (field: HTMLTextAreaElement) => {
    field.dataset.size = sizeClass(field.value);
    if (CSS.supports('field-sizing', 'content')) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  };

  const blocks = Array.from({ length: 9 }, (_, i) => {
    const d = around(i);
    const open = h(
      'button',
      { type: 'button', class: 'block-open', onclick: (e) => openFromOverview(d, e) },
      h('span'),
    );
    return h(
      'section',
      { class: 'block', style: `--c:${hue(d)};--bx:${(i % 3) - 1};--by:${Math.floor(i / 3) - 1}` },
      h(
        'div',
        { class: 'block-grid' },
        Array.from({ length: 9 }, (_, j) => square(d, around(j))),
      ),
      open,
    );
  });
  const world = h('div', { class: 'world' }, blocks);
  const stage = h('div', { class: 'stage' }, world);

  // ---- left column: live minimap and the list of directions ----
  const lens = h('span', { class: 'mini-lens', 'aria-hidden': 'true' });
  const miniBlocks = Array.from({ length: 9 }, (_, i) =>
    h(
      'button',
      {
        type: 'button',
        class: 'mini-block',
        style: `--c:${hue(around(i))}`,
        onclick: (e) => {
          if (!e.detail) setFocus(around(i));
        },
      },
      Array.from({ length: 9 }, (_, j) => h('i', { class: j === 4 ? 'mid' : '' })),
    ),
  );
  const mini = h('div', { class: 'mini' }, miniBlocks, lens);
  const pickAt = (e: PointerEvent) => {
    const r = mini.getBoundingClientRect();
    const at = (v: number, size: number) => Math.min(2, Math.max(0, Math.floor((v / size) * 3)));
    setFocus(around(at(e.clientY - r.top, r.height) * 3 + at(e.clientX - r.left, r.width)));
  };
  mini.onpointerdown = (e) => {
    mini.setPointerCapture(e.pointerId);
    pickAt(e);
  };
  mini.onpointermove = (e) => {
    if (mini.hasPointerCapture(e.pointerId)) pickAt(e);
  };

  const order = [-1, 0, 1, 2, 3, 4, 5, 6, 7];
  const listPill = h('span', { class: 'dirs-pill', 'aria-hidden': 'true' });
  const rows = order.map((d) =>
    h(
      'button',
      { type: 'button', style: `--c:${hue(d)}`, onclick: () => setFocus(d) },
      icon(dirIcon(d)),
      h('span'),
      h('b'),
    ),
  );
  const side = h('div', { class: 'side' }, mini, h('div', { class: 'dirs' }, listPill, rows));

  const facts = h('aside', { class: 'facts' });
  const el = h('div', { class: 'map' }, side, stage, facts, lensFilter(74, 15));

  // ---- camera ----
  function setFocus(d: number, { quiet = false } = {}) {
    if (d === focus && !quiet) return;
    const from = place(focus),
      to = place(d);
    focus = d;
    onFocus(d);
    apply();
    renderFacts();
    if (quiet) return;
    const dx = Math.sign((to % 3) - (from % 3)),
      dy = Math.sign(Math.floor(to / 3) - Math.floor(from / 3));
    if (!out)
      play(stage, [{ scale: 1 }, { scale: 0.97, offset: 0.3 }, { scale: 1 }], { duration: 560 });
    play(
      facts,
      [
        { opacity: 0, transform: `translate(${dx * 16}px,${dy * 16}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 420, delay: 90 },
    );
  }
  function apply() {
    const at = place(focus);
    el.classList.toggle('is-out', out);
    world.style.setProperty('--col', String(at % 3));
    world.style.setProperty('--row', String(Math.floor(at / 3)));
    lens.style.setProperty('--col', String(at % 3));
    lens.style.setProperty('--row', String(Math.floor(at / 3)));
    listPill.style.setProperty('--i', String(focus + 1));
    listPill.style.setProperty('--c', hue(focus));
    blocks.forEach((b, i) => {
      b.classList.toggle('is-focus', i === at);
      pick(b, '.block-grid').inert = out || i !== at;
      pick(b, '.block-open').hidden = !out;
    });
    miniBlocks.forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)));
    rows.forEach((b, i) => b.setAttribute('aria-pressed', String(order[i] === focus)));
  }
  /** Zoom between one block and all nine, keeping the focused block where the eye already is. */
  function setOut(next: boolean) {
    if (next === out) return;
    const block = blocks[place(focus)];
    const a = block.getBoundingClientRect();
    out = next;
    onZoom();
    world.style.transition = 'none';
    apply();
    cells.forEach(({ field }) => field && grow(field));
    const b = block.getBoundingClientRect(),
      o = stage.getBoundingClientRect();
    const settled = getComputedStyle(world).transform;
    world.style.transition = '';
    if (reducedMotion() || !a.width) return;
    const k = a.width / b.width;
    const shift = (a0: number, aSize: number, b0: number, bSize: number, origin: number) =>
      a0 + aSize / 2 - origin - k * (b0 + bSize / 2 - origin);
    const start = `translate(${shift(a.left, a.width, b.left, b.width, o.left)}px,${shift(a.top, a.height, b.top, b.height, o.top)}px) scale(${k})`;
    const rest = settled === 'none' ? '' : settled;
    stage.classList.add('is-zooming');
    world.animate(
      [{ transform: `${start} ${rest}` }, { transform: `translate(0px,0px) scale(1) ${rest}` }],
      { duration: 560, easing: EASE },
    ).onfinish = () => stage.classList.remove('is-zooming');
    blocks.forEach((other) => {
      if (other !== block)
        play(
          other,
          out
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }],
          { duration: 520 },
        );
    });
    if (!out)
      [side, facts].forEach((column, i) =>
        play(
          column,
          [
            { opacity: 0, transform: `translateX(${i ? 18 : -18}px)` },
            { opacity: 1, transform: 'none' },
          ],
          { delay: 160 },
        ),
      );
  }
  function openFromOverview(d: number, e: MouseEvent) {
    const target = (getFrame().getRootNode() as ShadowRoot)
      .elementsFromPoint(e.clientX, e.clientY)
      .find((node) => node.classList.contains('sq'));
    setFocus(d, { quiet: true });
    setOut(false);
    if (e.detail && target?.classList.contains('is-empty'))
      target.querySelector('textarea')?.focus({ preventScroll: true });
  }
  function move(key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown') {
    const at = place(focus),
      col = at % 3,
      row = Math.floor(at / 3);
    const [dc, dr] = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[key];
    const c = col + dc,
      r = row + dr;
    if (c < 0 || c > 2 || r < 0 || r > 2) {
      play(
        stage,
        [
          { transform: 'none' },
          { transform: `translate(${-dc * 10}px,${-dr * 10}px)` },
          { transform: 'none' },
        ],
        { duration: 260 },
      );
    } else setFocus(around(r * 3 + c));
  }
  let swipe: Touch | null = null;
  stage.addEventListener(
    'touchstart',
    (e) => {
      swipe = e.touches.length === 1 && !out ? e.touches[0] : null;
    },
    { passive: true, signal: signal() },
  );
  stage.addEventListener(
    'touchend',
    (e) => {
      if (!swipe) return;
      const dx = e.changedTouches[0].clientX - swipe.clientX,
        dy = e.changedTouches[0].clientY - swipe.clientY;
      swipe = null;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6)
        move(dx < 0 ? 'ArrowRight' : 'ArrowLeft');
    },
    { passive: true, signal: signal() },
  );

  // ---- content ----
  function write(field: HTMLTextAreaElement | undefined, value: string, force = false) {
    if (!field || (!force && activeElement() === field) || field.value === value) return;
    field.value = value;
    grow(field);
  }
  const fill = (node: HTMLElement, name: string) => {
    if (node.dataset.icon === name) return;
    node.dataset.icon = name;
    node.replaceChildren(icon(name));
  };
  const pips = (d: number) =>
    h(
      'span',
      { class: 'pips', 'aria-hidden': 'true' },
      S.acts[d].map((a) => h('i', { class: a ? 'on' : '' })),
    );
  function syncAction(d: number, s: number, action: Action | undefined) {
    const c = cellAt(d, s);
    c.el.classList.toggle('is-empty', !action);
    fill(c.iconSlot, action ? iconFor(action.name, d) : 'plus');
    if (c.more) c.more.hidden = !action;
    const others = action?.dirs.filter((v) => v !== d) ?? [];
    c.meta.replaceChildren(
      ...(others.length
        ? [
            h(
              'span',
              { class: 'sq-marks' },
              others.map((v) =>
                h(
                  'span',
                  { class: 'mark', style: `--c:${hue(v)}`, title: dirName(v) },
                  icon(dirIcon(v)),
                ),
              ),
            ),
          ]
        : []),
    );
  }
  /** Squares whose habit is done today glow a little; the labels say it too. */
  function marks() {
    for (let d = 0; d < SIDE; d++)
      S.acts[d].forEach((a, s) => {
        const c = cellAt(d, s),
          done = a !== null && isDoneToday(id(a.n)),
          note = done ? `, ${tr('Сделано сегодня')}` : '';
        c.el.classList.toggle('is-done', done);
        c.el.title = done ? tr('Сделано сегодня') : '';
        c.field?.setAttribute('aria-label', a ? a.n + note : tr('Новое действие'));
        c.more?.setAttribute(
          'aria-label',
          a ? `${tr('Подробнее')}: ${a.n}${note}` : tr('Подробнее'),
        );
      });
  }
  function syncMini(block: HTMLElement, d: number) {
    block.setAttribute('aria-label', dirName(d));
    ([...block.children] as HTMLElement[]).forEach((dot, j) => {
      const s = around(j);
      dot.classList.toggle('on', s < 0 || d < 0 || Boolean(S.acts[d][s]));
      if (d < 0 && s >= 0) dot.style.setProperty('--c', hue(s));
    });
  }
  function sync() {
    marks();
    const actions = new Map(actionList().map((a) => [a.id, a]));
    for (let d = 0; d < SIDE; d++) {
      S.acts[d].forEach((a, s) => {
        syncAction(d, s, a ? actions.get(id(a.n)) : undefined);
        write(cellAt(d, s).field, a?.n ?? '');
      });
      const mid = cellAt(d, -1),
        hub = cellAt(-1, d);
      fill(mid.iconSlot, dirIcon(d));
      fill(hub.iconSlot, dirIcon(d));
      write(mid.field, dirName(d));
      mid.field?.setAttribute('aria-label', `${tr('Направление')}: ${dirName(d)}`);
      if (hub.label) {
        hub.label.textContent = dirName(d);
        hub.label.dataset.size = sizeClass(dirName(d));
      }
      mid.meta.replaceChildren(pips(d));
      hub.meta.replaceChildren(pips(d));
    }
    const core = cellAt(-1, -1);
    fill(core.iconSlot, 'star');
    write(core.field, dirName(-1));
    core.field?.setAttribute('aria-label', tr('Главная цель'));
    blocks.forEach((b, i) => {
      const open = pick(b, '.block-open');
      open.setAttribute('aria-label', dirName(around(i)));
      pick(open, 'span').textContent = dirName(around(i));
      syncMini(miniBlocks[i], around(i));
    });
    rows.forEach((row, i) => {
      row.setAttribute('aria-label', dirName(order[i]));
      row.title = dirName(order[i]);
      row.children[1].textContent = dirName(order[i]);
      row.children[2].textContent = String((i ? filled(order[i]) : actions.size) || '');
    });
    renderFacts();
  }

  // ---- right column ----
  function section(title: string, items: HTMLElement[]) {
    return items.length
      ? h(
          'section',
          {},
          h('h2', {}, title),
          h(
            'ul',
            {},
            items.map((item) => h('li', {}, item)),
          ),
        )
      : null;
  }
  function renderFacts() {
    const all = actionList();
    // A new map has nothing to say yet: give the place to the squares.
    el.classList.toggle('is-bare', !all.length && !S.goals.length);
    const mine = focus < 0 ? all : all.filter((a) => a.dirs.includes(focus));
    const goals = byDeadline(S.goals).filter((g) => focus < 0 || g.d === focus);
    const links = S.dirs
      .map((_, d) => ({ d, by: mine.filter((a) => a.dirs.includes(d)) }))
      .filter((v) => v.d !== focus && v.by.length);
    const shared = all.filter((a) => a.dirs.length > 1);
    facts.setAttribute('aria-label', dirName(focus));
    facts.replaceChildren(
      ...[
        section(
          tr('Цели'),
          goals.map((g) =>
            h(
              'button',
              {
                type: 'button',
                class: 'fact-goal',
                style: `--c:${hue(g.d)};--p:${g.p / 100}`,
                onclick: openGoals,
              },
              h('span', {}, g.n),
              h('b', {}, `${g.p}%`),
              h('i'),
            ),
          ),
        ),
        focus >= 0
          ? section(
              tr('Связано'),
              links.map(({ d, by }) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'fact-link',
                    style: `--c:${hue(d)}`,
                    onclick: () => setFocus(d),
                  },
                  icon(dirIcon(d)),
                  h('span', {}, dirName(d), h('small', {}, by.map((a) => a.name).join(', '))),
                ),
              ),
            )
          : section(
              tr('Общие действия'),
              shared.map((a) =>
                h(
                  'button',
                  {
                    type: 'button',
                    style: `--c:${hue(a.home)}`,
                    onclick: (e) => openEditor({ action: a.id }, e.currentTarget),
                  },
                  icon(iconFor(a.name, a.home)),
                  h('span', {}, a.name),
                ),
              ),
            ),
      ].filter((part) => part !== null),
    );
  }

  /** Node keys and screen places of the squares on show, for the morph into the graph. */
  function rects(): Map<string, Landing> {
    const found = new Map<string, Landing>();
    const view = stage.getBoundingClientRect();
    // While the camera is still travelling, squares outside the stage have no visible place to start from.
    const inView = (r: DOMRect) =>
      r.left > view.left - r.width / 2 &&
      r.right < view.right + r.width / 2 &&
      r.top > view.top - r.height / 2 &&
      r.bottom < view.bottom + r.height / 2;
    const add = (key: string, node: Element, color: string) => {
      const r = node.getBoundingClientRect();
      if (r.width && inView(r) && !found.has(key)) found.set(key, { rect: r, color });
    };
    const visible = out ? order : [focus];
    visible.forEach((d) => {
      for (let s = -1; s < 8; s++) {
        const node = cellAt(d, s).el;
        if (d < 0) add(s < 0 ? 'core' : `d${s}`, node, hue(s));
        else if (s < 0) add(`d${d}`, node, hue(d));
        else {
          const a = S.acts[d][s];
          if (a) add(`a:${id(a.n)}`, node, hue(d));
        }
      }
    });
    return found;
  }
  function enter() {
    play(
      side,
      [
        { opacity: 0, transform: 'translateX(-14px)' },
        { opacity: 1, transform: 'none' },
      ],
      { delay: 60 },
    );
    play(
      facts,
      [
        { opacity: 0, transform: 'translateX(14px)' },
        { opacity: 1, transform: 'none' },
      ],
      { delay: 220 },
    );
  }
  /** Squares arrive from the middle outwards; `delay` lets a morph land first. */
  function enterSquares(delay = 0) {
    for (let s = -1; s < 8; s++) {
      const { el: node } = cellAt(focus, s);
      play(
        node,
        [
          { opacity: 0, transform: delay ? 'none' : 'scale(.9)' },
          { opacity: 1, transform: 'none' },
        ],
        { delay: delay + (s < 0 ? 0 : 60 + s * 26), duration: delay ? 260 : 460 },
      );
    }
  }
  apply();
  sync();
  return {
    el,
    sync,
    marks,
    setFocus,
    setOut,
    move,
    rects,
    enter,
    enterSquares,
    get focus() {
      return focus;
    },
    get out() {
      return out;
    },
  };
}
