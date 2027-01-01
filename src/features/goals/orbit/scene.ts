// The living canvas: one set of bodies that changes places between graph, table and goals.
import { DIR_ICONS, HUES, iconFor } from '../palette';
import { NAME_MAX, S, SIDE, actionList, addAction, dirName, id, tr } from '../model';
import { h, icon, later, pick, signal, svg } from '../dom';
import { goalsLayout, graphLayout, tableLayout, type Cap, type Layout, type Point } from './layout';
import { isDoneToday } from '../habits';
import { createCamera, type Free } from './camera';
import { createSky } from './sky';
import { createLines, type Mode, type Model } from './lines';
import { bodyKey, keyed, range, setIcon } from './parts';

const LINKS_WAIT = 430; // lines come back once the bodies are almost in place
const NARROW = 106; // squares narrower than this use a smaller type size
const FAR = 0.72; // below this zoom only the spheres keep their captions
const PHONE_TABLE_H = 590;
const capSize = (el: HTMLElement): Cap => ({ w: el.offsetWidth, h: el.offsetHeight });
const isSpace = (mode: Mode) => mode === 'goals' || mode === 'wishes';

interface SceneOptions {
  stage: HTMLElement;
  free: () => Free;
  isSmall: () => boolean;
  onSelect: (key: string | null, byKeyboard: boolean) => void;
}
export type Scene = ReturnType<typeof createScene>;

export function createScene({ stage, free, isSmall, onSelect }: SceneOptions) {
  const sky = createSky(stage),
    lines = createLines();
  const bodies = h('div', { class: 'bodies' }),
    extra = h('div', { class: 'bodies' });
  const world = h('div', { class: 'world' }, lines.el, bodies, extra);
  stage.append(world);
  let mode: Mode = 'graph',
    selected: string | null = null,
    timer = 0,
    started = false;
  let layout: Layout = { W: 1, H: 1, pos: new Map(), rings: [] };
  const camera = createCamera(stage, world, free, (cam) => {
    world.classList.toggle('is-far', cam.z < FAR);
    sky.move(cam);
  });
  const extras = () => [...extra.children] as HTMLElement[];
  const actionAt = (d: number, s: number) => {
    const a = S.acts[d][s];
    return a ? `a:${id(a.n)}` : '';
  };

  // ---- bodies ----
  const button = (key: string, cls: string, ...kids: (Node | false)[]) =>
    h(
      'button',
      {
        class: `body ${cls}`,
        type: 'button',
        'data-key': key,
        onclick: (e) => choose(key, e.detail === 0),
      },
      ...kids,
    );
  const orb = (name?: string) => h('span', { class: 'orb' }, name ? icon(name) : null);
  const ticks = svg(
    'svg',
    { class: 'ticks', viewBox: '-100 -100 200 200', 'aria-hidden': 'true' },
    range(SIDE * SIDE).map((i) => {
      const a = ((i - 3.5) / (SIDE * SIDE)) * Math.PI * 2 - Math.PI / 2,
        x = Math.cos(a),
        y = Math.sin(a);
      return svg('line', {
        x1: x * 82,
        y1: y * 82,
        x2: x * 90,
        y2: y * 90,
        style: `--c:${HUES[Math.floor(i / SIDE)]}`,
      });
    }),
  );
  const coreName = h('span', { class: 'core-name' }),
    coreSide = h('span', { class: 'core-side', 'aria-hidden': 'true' });
  const core = button(
    'core',
    'core',
    h('span', { class: 'halo' }),
    ticks,
    orb(),
    coreName,
    coreSide,
  );
  const coloured = (d: number, el: HTMLElement) => {
    el.style.setProperty('--c', HUES[d]);
    return el;
  };
  const dirs = range(SIDE).map((d) =>
    coloured(d, button(`d:${d}`, 'dir', orb(DIR_ICONS[d]), h('span', { class: 'cap' }))),
  );
  const slots = range(SIDE).map((d) =>
    range(SIDE).map((s) =>
      coloured(
        d,
        button(
          `s:${d}:${s}`,
          'act',
          orb(DIR_ICONS[d]),
          h('span', { class: 'cap' }),
          h('span', { class: 'tile' }, h('span', { class: 'tile-name' }), icon('plus')),
        ),
      ),
    ),
  );
  const eachSlot = (run: (el: HTMLElement, d: number, s: number) => void) =>
    slots.forEach((row, d) => row.forEach((el, s) => run(el, d, s)));
  bodies.append(core, ...slots.flat(), ...dirs);

  /** A square stands for its action, so copies of one action select the same thing. */
  function choose(key: string, byKeyboard: boolean) {
    const [kind, d, s] = key.split(':');
    if (kind !== 's') onSelect(key, byKeyboard);
    else if (actionAt(Number(d), Number(s))) onSelect(actionAt(Number(d), Number(s)), byKeyboard);
    else typeInto(Number(d), Number(s));
  }
  /** Click on an empty square turns it into a field; Enter goes on to the next empty one. */
  function typeInto(d: number, s: number) {
    const p = layout.pos.get(`s:${d}:${s}`);
    if (!p || mode !== 'table') return;
    let done = false;
    const close = (next: boolean) => {
      if (done) return;
      done = true;
      const name = field.value.trim();
      field.remove();
      if (name) addAction(d, s, name);
      const slot = next && name ? S.acts[d].findIndex((a) => !a) : -1;
      if (slot >= 0) typeInto(d, slot);
    };
    const field = h('input', {
      class: 'tile-field',
      'aria-label': `${tr('Новое действие')}: ${dirName(d)}`,
      maxlength: NAME_MAX,
      style: `--c:${HUES[d]};left:${p.x}px;top:${p.y}px`,
      onblur: () => close(false),
      onkeydown: (e) => {
        if (e.key === 'Enter') close(true);
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        field.value = '';
        close(false);
      },
    });
    world.append(field);
    field.focus({ preventScroll: true });
  }

  function syncText(m: Model) {
    const name = dirName(-1);
    coreName.textContent = name;
    coreSide.textContent = name;
    core.setAttribute('aria-label', name);
    [...ticks.children].forEach((line, i) =>
      line.classList.toggle('is-on', !!S.acts[Math.floor(i / SIDE)][i % SIDE]),
    );
    dirs.forEach((el, d) => (pick(el, '.cap').textContent = dirName(d)));
    const homes = new Map(m.acts.map((a) => [a.id, a.home]));
    const seen = new Set<string>();
    eachSlot((el, d, s) => {
      const text = S.acts[d][s]?.n ?? '',
        key = id(text);
      el.classList.toggle('is-empty', !text);
      el.classList.toggle('is-copy', !!text && seen.has(key));
      if (text) {
        seen.add(key);
        pick(el, '.cap').textContent = text;
        setIcon(pick(el, '.orb'), iconFor(text, homes.get(key) ?? d));
      }
      const tile = pick(el, '.tile-name');
      tile.textContent = text;
      tile.lang = /[а-яё]/i.test(text) ? 'ru' : 'en'; // for hyphens
    });
    marks();
  }
  /** Actions whose habit is done today glow a little. */
  function marks() {
    eachSlot((el, d, s) => {
      const text = S.acts[d][s]?.n ?? '',
        done = !!text && isDoneToday(id(text));
      el.classList.toggle('is-done', done);
      el.setAttribute(
        'aria-label',
        [
          ...(text ? [text, dirName(d)] : [`${tr('Новое действие')}: ${dirName(d)}`]),
          ...(done ? [tr('Сделано сегодня')] : []),
        ].join(', '),
      );
    });
  }
  function syncExtra(m: Model) {
    const items = [
      ...m.goals.map((g) => ({ key: g.key, kind: 'goal', name: g.n, color: HUES[g.d] })),
      ...m.wishes.map((g) => ({ key: g.key, kind: 'wish', name: g.n, color: '' })),
    ];
    keyed(
      extra,
      items,
      (x) => x.key,
      (x) =>
        button(
          x.key,
          `${x.kind} is-new`,
          orb(x.kind === 'goal' ? 'target' : 'star'),
          h('span', { class: 'cap' }),
        ),
      (el, x) => {
        pick(el, '.cap').textContent = x.name;
        el.setAttribute('aria-label', x.name);
        if (x.color) el.style.setProperty('--c', x.color);
      },
    );
  }

  // ---- placing ----
  function place(el: HTMLElement, p: Point | undefined, shown: boolean) {
    el.classList.toggle('is-gone', !shown);
    el.inert = !shown;
    if (!p) return;
    el.style.translate = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
    const far = Math.hypot(p.x, p.y) || 1; // the centre goal is the light source
    el.style.setProperty('--lx', `${(50 - (p.x / far) * 24).toFixed(1)}%`);
    el.style.setProperty('--ly', `${(50 - (p.y / far) * 24).toFixed(1)}%`);
  }
  const model = (): Model => ({
    acts: actionList(),
    goals: S.goals.map((g) => ({ n: g.n, d: g.d, key: bodyKey('g', g.n) })),
    wishes: S.wishes.map((n) => ({ n, key: bodyKey('w', n) })),
  });

  let lastShape = '',
    lastLayout = layout;
  /** The same shape is solved only once. */
  function measured(m: Model): Layout {
    const f = free();
    const shape = JSON.stringify([
      isSpace(mode) ? 'space' : mode,
      f.w,
      f.h,
      isSmall(),
      m.acts,
      m.goals,
      m.wishes,
      [...world.querySelectorAll<HTMLElement>('.cap')].map(
        (el) => `${el.offsetWidth}x${el.offsetHeight}`,
      ),
    ]);
    if (shape !== lastShape) {
      lastLayout = measure(m, f);
      lastShape = shape;
    }
    return lastLayout;
  }
  function measure(m: Model, f: Free): Layout {
    const small = isSmall();
    if (mode === 'table') return tableLayout({ W: f.w, H: small ? PHONE_TABLE_H : f.h, small });
    const dirCaps = dirs.map((el) => capSize(pick(el, '.cap')));
    if (isSpace(mode)) {
      const caps = new Map(extras().map((el) => [el.dataset.k, capSize(pick(el, '.cap'))]));
      const capped = <T extends { key: string }>(list: T[]) =>
        list.map((g) => ({ ...g, cap: caps.get(g.key) ?? { w: 0, h: 0 } }));
      return goalsLayout({
        W: f.w,
        H: f.h,
        small,
        dirCaps,
        moons: m.acts,
        goals: capped(m.goals),
        wishes: capped(m.wishes),
      });
    }
    const caps = new Map<string, Cap>();
    eachSlot((el, d, s) => {
      if (actionAt(d, s)) caps.set(actionAt(d, s), capSize(pick(el, '.cap')));
    });
    return graphLayout({
      W: small ? 560 : Math.max(f.w, 760),
      H: small ? 820 : Math.max(f.h, 560),
      small,
      dirCaps,
      acts: m.acts.map((a) => ({ ...a, cap: caps.get(`a:${a.id}`) ?? { w: 0, h: 0 } })),
    });
  }
  function placeAll() {
    const { pos } = layout,
      space = isSpace(mode);
    place(core, pos.get('core'), true);
    dirs.forEach((el, d) => place(el, pos.get(`d:${d}`), true));
    eachSlot((el, d, s) => {
      if (mode === 'table') return place(el, pos.get(`s:${d}:${s}`), true);
      const key = actionAt(d, s),
        single = !!key && !el.classList.contains('is-copy');
      place(el, pos.get(key || `d:${d}`), single && !space);
      // Around the goals the actions stay as small moons that cannot be pressed.
      if (space && single) el.classList.remove('is-gone');
    });
    extras().forEach((el) => {
      const key = el.dataset.k ?? '',
        p = pos.get(key);
      if (el.classList.contains('is-new')) {
        place(el, lastWish?.key === key ? lastWish.at : (p ?? { x: 0, y: 0 }), false);
        void el.offsetWidth;
        el.classList.remove('is-new');
      }
      if (p) place(el, p, true);
      else place(el, el.style.translate ? undefined : { x: 0, y: 0 }, false);
    });
  }
  let lastWish: { key: string; at: Point } | null = null;
  /** Remember where a wish floats so that the goal made from it can fly from there. */
  const rememberWish = (n: string) => {
    lastWish = { key: bodyKey('g', n), at: layout.pos.get(bodyKey('w', n)) ?? { x: 0, y: 0 } };
  };

  // ---- selection ----
  function litKeys(m: Model): Set<string> | null {
    if (!selected || selected === 'core') return null;
    const lit = new Set([selected]),
      kind = selected[0];
    if (kind === 'a')
      m.acts.find((x) => `a:${x.id}` === selected)?.dirs.forEach((d) => lit.add(`d:${d}`));
    else if (kind === 'd') {
      lit.add('core');
      m.acts
        .filter((a) => a.dirs.includes(Number(selected![2])))
        .forEach((a) => lit.add(`a:${a.id}`));
      m.goals.filter((g) => `d:${g.d}` === selected).forEach((g) => lit.add(g.key));
    } else if (kind === 'g') {
      const goal = m.goals.find((x) => x.key === selected);
      if (goal) {
        lit.add(`d:${goal.d}`);
        m.acts.filter((a) => a.home === goal.d).forEach((a) => lit.add(`a:${a.id}`));
      }
    }
    return lit;
  }
  function light(m = model()) {
    const lit = litKeys(m);
    world.classList.toggle('has-selection', !!lit);
    const mark = (el: HTMLElement, key: string) => {
      el.classList.toggle('is-lit', !!lit?.has(key));
      el.classList.toggle('is-selected', !!key && key === selected);
    };
    mark(core, 'core');
    dirs.forEach((el, d) => mark(el, `d:${d}`));
    eachSlot((el, d, s) => mark(el, actionAt(d, s)));
    extras().forEach((el) => mark(el, el.dataset.k ?? ''));
    lines.light(lit, selected);
  }
  function draw(m: Model, fresh: boolean) {
    lines.draw(m, mode, layout, selected, fresh);
    light(m);
  }

  // ---- camera ----
  function home(now = false) {
    const f = free(),
      table = mode === 'table';
    const z = table ? 1 : Math.min(1.15, f.w / layout.W, f.h / layout.H);
    camera[now ? 'jump' : 'glide']({ x: table ? -layout.W : 0, y: table ? -layout.H : 0, z });
  }
  function approach() {
    const f = free();
    if (!selected || selected === 'core') return home();
    if (mode === 'table') {
      const spot = slots.flat().find((el) => {
        const [, d, s] = (el.dataset.key ?? '').split(':').map(Number);
        return actionAt(d, s) === selected;
      });
      const p = layout.pos.get(selected[0] === 'd' ? selected : (spot?.dataset.key ?? ''));
      if (p) camera.glide(p);
      return;
    }
    const p = layout.pos.get(selected);
    if (!p) return;
    const points = [...(litKeys(model()) ?? [])].flatMap((k) => layout.pos.get(k) ?? []);
    const xs = points.map((q) => q.x),
      ys = points.map((q) => q.y);
    const l = Math.min(...xs),
      r = Math.max(...xs),
      top = Math.min(...ys),
      b = Math.max(...ys);
    const fit = Math.min(f.w / (r - l + 190), f.h / (b - top + 190));
    const base = Math.min(f.w / layout.W, f.h / layout.H);
    const z = Math.min(mode === 'graph' ? 1.4 : 1.2, Math.max(fit, isSmall() ? 0.85 : base * 1.05));
    const lean = fit >= z ? 0 : 0.6; // when not everything fits, stay closer to the chosen body
    camera.glide({
      x: ((l + r) / 2) * (1 - lean) + p.x * lean,
      y: ((top + b) / 2 + 12) * (1 - lean) + p.y * lean,
      z,
    });
  }

  function arrange({ now = false, keepCamera = false } = {}) {
    const m = model(),
      before = layout;
    syncText(m);
    syncExtra(m);
    world.dataset.mode = mode;
    layout = measured(m);
    if (layout.tile) {
      world.style.setProperty('--tw', `${layout.tile.w}px`);
      world.style.setProperty('--th', `${layout.tile.h}px`);
      world.classList.toggle('is-narrow', layout.tile.w < NARROW);
    }
    const moved =
      before.pos.size !== layout.pos.size ||
      [...layout.pos].some(([k, p]) => {
        const q = before.pos.get(k);
        return !q || Math.hypot(p.x - q.x, p.y - q.y) > 1;
      });
    camera.limit({ W: layout.W, H: layout.H, zoom: mode !== 'table' });
    placeAll();
    if (!keepCamera) {
      if (selected) approach();
      else home(now);
    }
    // A change in the middle of a move must not cancel the lines that are still to come.
    if (!moved) {
      if (!lines.el.classList.contains('is-held')) draw(m, false);
      return;
    }
    clearTimeout(timer);
    lines.el.classList.add('is-held');
    light(m);
    timer = later(
      () => {
        lines.drawRings(layout);
        lines.el.classList.remove('is-held');
        draw(model(), true);
      },
      started ? LINKS_WAIT : 260,
    );
  }
  signal().addEventListener('abort', () => clearTimeout(timer));

  return {
    marks,
    setMode(next: Mode) {
      if (next === mode && started) return;
      const same = started && isSpace(mode) && isSpace(next);
      mode = next;
      if (same) {
        world.dataset.mode = mode;
        light();
        home();
        return;
      }
      if (started) return arrange();
      // First frame: everything is folded into the centre, then unfolds.
      world.classList.add('is-folded', 'is-opening');
      arrange({ now: true });
      void world.offsetWidth;
      requestAnimationFrame(() => world.classList.remove('is-folded'));
      later(() => world.classList.remove('is-folded'), 120);
      later(() => world.classList.remove('is-opening'), 1300);
      started = true;
    },
    select(key: string | null) {
      selected = key;
      if (mode === 'table') draw(model(), false);
      else light();
      approach();
    },
    sync: () => arrange({ keepCamera: true }),
    resize() {
      arrange({ now: !selected });
      sky.paint();
    },
    refocus: approach,
    home: () => home(),
    zoom: (factor: number) => camera.zoomAt(factor),
    repaint: sky.paint,
    rememberWish,
  };
}
