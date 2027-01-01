// Orbits and links between the bodies.
import { HUES } from '../palette';
import { S, id, type Action } from '../model';
import { svg } from '../dom';
import { curve, type Layout } from './layout';
import { range } from './parts';

export type Mode = 'graph' | 'table' | 'goals' | 'wishes';
export interface Model {
  acts: Action[];
  goals: { key: string; n: string; d: number }[];
  wishes: { key: string; n: string }[];
}
type Kind = 'core' | 'home' | 'also' | 'goal';
interface Wanted {
  key: string;
  kind: Kind;
  a: string;
  b: string;
  color: string;
  /** Bodies that light this line up. */
  keys: string[];
}
const BEND: Record<Kind, number> = { also: 0.2, core: 0.1, home: 0.16, goal: 0.16 };

function wanted(m: Model, mode: Mode, layout: Layout, selected: string | null): Wanted[] {
  const list: Wanted[] = [];
  const add = (kind: Kind, a: string, b: string, color: string, keys = [a, b]) => {
    if (layout.pos.has(a) && layout.pos.has(b))
      list.push({ key: `${mode}|${kind}|${a}|${b}`, kind, a, b, color, keys });
  };
  range(8).forEach((d) => add('core', 'core', `d:${d}`, HUES[d]));
  if (mode === 'table') {
    const action = m.acts.find((x) => `a:${x.id}` === selected);
    if (!action || !selected) return list;
    S.acts.forEach((row, d) =>
      row.forEach((cell, s) => {
        if (!cell || id(cell.n) !== action.id) return;
        action.dirs
          .filter((x) => x !== d)
          .forEach((x) => add('also', `s:${d}:${s}`, `d:${x}`, HUES[x], [selected, `d:${x}`]));
      }),
    );
  } else if (mode === 'graph') {
    m.acts.forEach((a) =>
      a.dirs.forEach((d) =>
        d === a.home
          ? add('home', `d:${d}`, `a:${a.id}`, HUES[d])
          : add('also', `a:${a.id}`, `d:${d}`, HUES[d]),
      ),
    );
  } else m.goals.forEach((g) => add('goal', `d:${g.d}`, g.key, HUES[g.d]));
  return list;
}

export function createLines() {
  const ringLayer = svg('g', { class: 'rings' }),
    lineLayer = svg('g', { class: 'lines' });
  const el = svg(
    'svg',
    { class: 'links', width: 1, height: 1, 'aria-hidden': 'true' },
    ringLayer,
    lineLayer,
  );
  const lines = new Map<string, Wanted & { el: SVGGElement }>();
  return {
    el,
    draw(m: Model, mode: Mode, layout: Layout, selected: string | null, fresh: boolean) {
      const list = wanted(m, mode, layout, selected),
        keep = new Set(list.map((l) => l.key));
      for (const [key, line] of lines)
        if (!keep.has(key)) {
          line.el.remove();
          lines.delete(key);
        }
      for (const l of list) {
        const d = curve(layout.pos.get(l.a)!, layout.pos.get(l.b)!, {
          vertical: mode === 'table',
          bend: BEND[l.kind],
        });
        let line = lines.get(l.key);
        if (!line) {
          line = {
            ...l,
            el: svg(
              'g',
              { class: `line ${l.kind}` },
              svg('path', { class: 'base', pathLength: 1 }),
              svg('path', { class: 'flow' }),
            ),
          };
          lineLayer.append(line.el);
          lines.set(l.key, line);
          if (!fresh) line.el.classList.add('is-drawn');
        }
        for (const path of line.el.children) path.setAttribute('d', d);
        line.el.style.setProperty('--c', l.color);
      }
      if (!fresh) return;
      for (const line of lines.values()) line.el.classList.remove('is-drawn');
      void el.getBoundingClientRect();
      for (const line of lines.values()) line.el.classList.add('is-drawn');
    },
    drawRings: (layout: Layout) =>
      ringLayer.replaceChildren(
        ...layout.rings.map((r, i) =>
          svg('ellipse', { rx: r.rx, ry: r.ry, pathLength: 1, class: `ring ring-${i}` }),
        ),
      ),
    light: (lit: Set<string> | null, selected: string | null) =>
      lines.forEach((l) =>
        l.el.classList.toggle(
          'is-lit',
          !!lit && !!selected && l.keys.includes(selected) && l.keys.every((k) => lit.has(k)),
        ),
      ),
  };
}
