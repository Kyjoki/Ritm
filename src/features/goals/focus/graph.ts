// «Граф»: the chosen node stands in the middle, its neighbours around it, the rest of the web recedes.
import { ICONS } from '../icons';
import { dirIcon, hue, iconFor } from '../palette';
import { tr } from '../model';
import { isDoneToday } from '../habits';
import { h, icon, observeSize, reducedMotion, signal, svg, targetOf } from '../dom';
import {
  buildWeb,
  layout,
  wrap,
  wrapFocus,
  type Spot,
  type WebLink,
  type WebNode,
} from './graph-layout';
import { attachCamera } from './camera';
import { play } from './ui';

const MOVE_MS = 760;
/** On a phone the web is drawn larger than the screen and then fitted into it. */
const PHONE_SCALE = 1.6;
const easeOut = (p: number) => 1 - (1 - p) ** 4;
type Point = { x: number; y: number };
const iconOf = (node: WebNode) =>
  node.kind === 'act' ? iconFor(node.name, node.d) : dirIcon(node.d);

const glyph = (name: string, size: number) =>
  svg('path', {
    class: 'glyph',
    d: ICONS[name],
    transform: `scale(${size / 24}) translate(-12 -12)`,
  });
const lines = (rows: string[], y: number, step: number, cls: string) =>
  svg(
    'text',
    { class: cls, y },
    rows.map((row, i) => svg('tspan', { x: 0, dy: i ? step : 0 }, row)),
  );

export interface Landing {
  rect: DOMRect;
  color: string;
}
interface GraphOptions {
  onFocus: (key: string) => void;
  openEditor: (key: string, anchor: { getBoundingClientRect: () => DOMRect }) => void;
}
export function createGraph({ onFocus, openEditor }: GraphOptions) {
  let web = buildWeb(),
    focus = 'core',
    trail: string[] = [];
  const pos = new Map<string, Point>();
  const nodeEls = new Map<string, { g: SVGGElement; sign: string }>();
  const linkEls = new Map<string, { link: WebLink; path: SVGPathElement; flow: SVGPathElement }>();
  const cam = { x: 0, y: 0, w: 1100, h: 760 };
  const size = { w: 1100, h: 760 };
  let raf = 0;

  const glow = (d: number) =>
    svg(
      'radialGradient',
      { id: `glow${d}` },
      svg('stop', { offset: '0', 'stop-color': hue(d), 'stop-opacity': 0.5 }),
      svg('stop', { offset: '.45', 'stop-color': hue(d), 'stop-opacity': 0.16 }),
      svg('stop', { offset: '1', 'stop-color': hue(d), 'stop-opacity': 0 }),
    );
  const orbFill = (d: number) =>
    svg(
      'radialGradient',
      { id: `orb${d}`, cx: '.36', cy: '.24', r: '.95' },
      svg('stop', { offset: '0', style: `stop-color:color-mix(in srgb, ${hue(d)} 38%, #fff)` }),
      svg('stop', { offset: '.34', 'stop-color': hue(d) }),
      svg('stop', { offset: '1', style: `stop-color:color-mix(in srgb, ${hue(d)} 72%, #2c1450)` }),
    );
  const all = [-1, 0, 1, 2, 3, 4, 5, 6, 7];
  const linkLayer = svg('g'),
    nodeLayer = svg('g');
  const canvas = svg(
    'svg',
    { class: 'web', role: 'group' },
    svg('defs', {}, all.map(glow), all.map(orbFill)),
    linkLayer,
    nodeLayer,
  );

  const crumbs = h('nav', { class: 'crumbs glass', 'aria-label': tr('Путь') });
  const facts = h(
    'button',
    { type: 'button', class: 'web-edit glass', onclick: () => edit() },
    icon('pen'),
    h('span', {}, tr('Изменить')),
  );
  const zoomButton = (name: string, label: string, onclick: () => void) =>
    h(
      'button',
      { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onclick },
      icon(name),
    );
  const scaleBy = (factor: number) => {
    zoom(factor);
    sleeping();
  };
  const top = h('div', { class: 'web-top' }, crumbs, facts);
  const tools = h(
    'div',
    { class: 'web-zoom glass' },
    zoomButton('plus', tr('Приблизить'), () => scaleBy(0.8)),
    zoomButton('minus', tr('Отдалить'), () => scaleBy(1.25)),
    zoomButton('fit', tr('Показать всё'), () => arrange()),
  );
  const el = h('div', { class: 'graph' }, canvas, top, tools);
  const zoom = attachCamera(canvas, cam, (key) => select(key ?? 'core'));
  const sleeping = () => canvas.classList.toggle('is-wide', cam.w > size.w * 1.12);
  canvas.addEventListener('wheel', sleeping, { passive: true });
  canvas.addEventListener('pointermove', sleeping, { passive: true });
  signal().addEventListener('abort', () => cancelAnimationFrame(raf));
  canvas.addEventListener('keydown', (e) => {
    const key = targetOf(e).closest<SVGElement>('[data-key]')?.dataset.key;
    if (key && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      select(key);
    }
  });

  // ---- drawing ----
  function drawNode(node: WebNode): SVGGElement {
    const g = svg('g', {
      class: `node node--${node.kind}`,
      'data-key': node.key,
      role: 'button',
      'aria-label': node.name,
      style: `--c:${hue(node.d)}`,
    });
    const iconName = iconOf(node);
    const small = svg('g', { class: 'small' });
    if (node.kind === 'dir') {
      const w = node.width ?? 0;
      small.append(
        svg('rect', { class: 'shape', x: -w / 2, y: -21, width: w, height: 42, rx: 15 }),
        svg('g', { transform: `translate(${-w / 2 + 22} 0)` }, glyph(iconName, 18)),
        svg('text', { class: 'cap cap--dir', x: 15, y: 5 }, node.name),
      );
    } else if (node.kind === 'core') {
      small.append(
        svg('circle', { r: 96, fill: 'url(#glow-1)' }),
        svg('circle', { class: 'orb', r: 42, fill: 'url(#orb-1)' }),
        glyph('star', 28),
        lines([node.name], 62, 0, 'cap cap--core'),
      );
    } else {
      small.append(
        svg('circle', { class: 'hit', r: 24 }),
        svg('circle', { class: 'shape', r: 20 }),
        glyph(iconName, 18),
        lines(wrap(node.name, 15), 36, 15, 'cap cap--act'),
      );
    }
    const big = svg(
      'g',
      { class: 'big' },
      svg('circle', { r: 190, fill: `url(#glow${node.d})`, class: 'aura' }),
      svg('circle', { class: 'orb', r: 60, fill: `url(#orb${node.d})` }),
      svg('circle', { class: 'orb-rim', r: 59 }),
      glyph(iconName, 40),
      lines(wrapFocus(node.name), 92, 24, 'cap cap--focus'),
    );
    g.append(small, big);
    return g;
  }
  const signature = (node: WebNode) => `${node.name}|${node.d}|${node.width ?? ''}`;
  function rebuild() {
    web = buildWeb();
    web.nodes = web.nodes.map((n) =>
      n.kind === 'dir' ? { ...n, width: 58 + n.name.length * 8.4 } : n,
    );
    const keep = new Set(web.nodes.map((n) => n.key));
    for (const [key, node] of nodeEls)
      if (!keep.has(key)) {
        node.g.remove();
        nodeEls.delete(key);
        pos.delete(key);
      }
    for (const node of web.nodes) {
      const old = nodeEls.get(node.key),
        sign = signature(node);
      if (old?.sign === sign) continue;
      const g = drawNode(node);
      if (old) old.g.replaceWith(g);
      else nodeLayer.append(g);
      nodeEls.set(node.key, { g, sign });
    }
    marks();
    linkLayer.replaceChildren();
    linkEls.clear();
    for (const link of web.links) {
      const attrs = { class: link.soft ? 'link link--soft' : 'link', style: `--c:${hue(link.d)}` };
      const path = svg('path', attrs),
        flow = svg('path', { class: 'flow', style: attrs.style, pathLength: 100 });
      linkLayer.append(path, flow);
      linkEls.set(`${link.a}>${link.b}`, { link, path, flow });
    }
  }
  function marks() {
    for (const [key, { g }] of nodeEls) {
      const done = key[0] === 'a' && isDoneToday(key.slice(2));
      g.classList.toggle('is-done', done);
      const name = nodeOf(key)?.name ?? '';
      g.setAttribute('aria-label', done ? `${name}, ${tr('Сделано сегодня')}` : name);
    }
  }
  function paint() {
    for (const [key, { g }] of nodeEls) {
      const p = pos.get(key);
      if (p) g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    }
    for (const { link, path, flow } of linkEls.values()) {
      const a = pos.get(link.a),
        b = pos.get(link.b);
      if (!a || !b) continue;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        bend = link.soft ? -0.2 : 0.13;
      const d = `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${((a.x + b.x) / 2 - dy * bend).toFixed(1)} ${((a.y + b.y) / 2 + dx * bend).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      path.setAttribute('d', d);
      if (flow.classList.contains('on')) flow.setAttribute('d', d);
    }
  }
  function dress(target: Map<string, Spot>) {
    canvas.classList.toggle('is-whole', focus === 'core');
    for (const [key, { g }] of nodeEls) {
      const depth = target.get(key)!.depth;
      g.classList.toggle('is-focus', key === focus);
      g.dataset.depth = String(Math.min(depth, 4));
      g.setAttribute('tabindex', depth <= 1 || focus === 'core' ? '0' : '-1');
      g.setAttribute('aria-pressed', String(key === focus));
    }
    for (const { link, path, flow } of linkEls.values()) {
      const lit = link.a === focus || link.b === focus;
      const depth = Math.max(target.get(link.a)!.depth, target.get(link.b)!.depth);
      path.classList.toggle('lit', lit);
      path.dataset.depth = String(Math.min(depth, 4));
      flow.classList.toggle('on', lit);
      flow.classList.toggle('back', link.b === focus);
    }
  }

  /** Move every node to its place around the focus; starts from wherever the nodes are now. */
  function arrange({ instant = false } = {}) {
    const narrow = size.w < 620;
    const k = narrow ? PHONE_SCALE : 1;
    const view = { w: size.w * k, h: size.h * k };
    // Breadcrumbs (they grow with the path; on a phone they take the whole row) and the zoom buttons.
    const path = narrow ? size.w - 20 : 150 + trail.length * 130;
    const edge = narrow ? 10 : 16;
    const controls = [
      { x: -size.w / 2 + edge + path / 2, y: -size.h / 2 + edge + 25, w: path, h: 54 },
      { x: size.w / 2 - 88, y: size.h / 2 - 41, w: 146, h: 54 },
    ].map((c) => ({ x: c.x * k, y: c.y * k, w: c.w * k, h: c.h * k }));
    const target = layout(web, focus, view.w, view.h, controls);
    dress(target);
    cancelAnimationFrame(raf);
    const from = new Map<string, Point>(),
      cam0 = { ...cam },
      began = performance.now();
    for (const [key, p] of target) from.set(key, pos.get(key) ?? { x: 0, y: 0 });
    const step = (now: number) => {
      const time = instant || reducedMotion() ? 1 : (now - began) / MOVE_MS;
      for (const [key, p] of target) {
        const a = from.get(key)!,
          k = easeOut(Math.min(1, Math.max(0, time * 1.16 - Math.min(p.depth, 4) * 0.04)));
        pos.set(key, { x: a.x + (p.x - a.x) * k, y: a.y + (p.y - a.y) * k });
      }
      const k = easeOut(Math.min(1, Math.max(0, time)));
      cam.x = cam0.x * (1 - k);
      cam.y = cam0.y * (1 - k);
      cam.w = cam0.w + (view.w - cam0.w) * k;
      cam.h = cam0.h + (view.h - cam0.h) * k;
      canvas.setAttribute('viewBox', `${cam.x - cam.w / 2} ${cam.y - cam.h / 2} ${cam.w} ${cam.h}`);
      paint();
      if (time < 1) raf = requestAnimationFrame(step);
    };
    step(began);
    sleeping();
    return target;
  }

  // ---- choosing ----
  function pathTo(key: string): string[] {
    if (key === 'core') return ['core'];
    if (key[0] === 'd') return ['core', key];
    const linked = web.links.filter((l) => l.b === key).map((l) => l.a);
    const from = trail.find((step) => linked.includes(step)) ?? linked[0];
    return ['core', from, key];
  }
  function select(key: string, { instant = false } = {}) {
    if (key === focus && key !== 'core') {
      edit();
      return;
    }
    const changed = key !== focus;
    focus = nodeEls.has(key) ? key : 'core';
    trail = pathTo(focus);
    onFocus(focus);
    arrange({ instant });
    drawCrumbs();
    if (changed)
      play(
        facts,
        [
          { opacity: 0, transform: 'translateX(-8px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320 },
      );
  }
  const nodeOf = (key: string) => web.nodes.find((n) => n.key === key);
  function drawCrumbs() {
    crumbs.replaceChildren(
      ...trail.flatMap((key, i) => {
        const node = nodeOf(key)!,
          last = i === trail.length - 1;
        const button = h(
          'button',
          {
            type: 'button',
            style: `--c:${hue(node.d)}`,
            'aria-current': last ? 'true' : null,
            onclick: () => {
              if (!last) select(key);
            },
          },
          icon(iconOf(node)),
          h('span', {}, node.name),
        );
        return i ? [h('i', { 'aria-hidden': 'true' }), button] : [button];
      }),
    );
  }
  const edit = () => openEditor(focus, { getBoundingClientRect: () => screenRect(focus, 62) });

  /** Screen rectangle of a node's round shape. */
  function screenRect(
    key: string,
    radius: number,
    at: Point = pos.get(key) ?? { x: 0, y: 0 },
  ): DOMRect {
    const r = canvas.getBoundingClientRect(),
      k = Math.min(r.width / cam.w, r.height / cam.h);
    const cx = r.left + r.width / 2 + (at.x - cam.x) * k,
      cy = r.top + r.height / 2 + (at.y - cam.y) * k,
      s = radius * k;
    return new DOMRect(cx - s, cy - s, s * 2, s * 2);
  }
  const radiusOf = (key: string) =>
    key === focus ? 60 : key === 'core' ? 42 : key[0] === 'd' ? 21 : 20;

  /** Open on a node. `rects` are squares of the table: nodes start from them. Returns where each one lands. */
  function enter(key: string, rects: Map<string, Landing> | null): Map<string, DOMRect> {
    fit();
    rebuild();
    pos.clear();
    focus = nodeEls.has(key) ? key : 'core';
    trail = pathTo(focus);
    const centre = canvas.getBoundingClientRect();
    Object.assign(cam, { x: 0, y: 0, w: size.w, h: size.h });
    for (const [k, { rect }] of rects ?? [])
      if (nodeEls.has(k))
        pos.set(k, {
          x: rect.left + rect.width / 2 - centre.left - size.w / 2,
          y: rect.top + rect.height / 2 - centre.top - size.h / 2,
        });
    const target = arrange();
    drawCrumbs();
    nodeEls.forEach(({ g }, k) =>
      play(g, [{ opacity: 0 }, { opacity: getComputedStyle(g).opacity }], {
        duration: 300,
        delay: rects?.has(k) ? 260 : 120 + target.get(k)!.depth * 90,
      }),
    );
    play(linkLayer, [{ opacity: 0 }, { opacity: 1 }], { duration: 520, delay: 180 });
    play(
      top,
      [
        { opacity: 0, transform: 'translateY(-10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { delay: 260 },
    );
    play(
      tools,
      [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { delay: 320 },
    );
    const landed = new Map<string, DOMRect>();
    if (rects)
      for (const k of rects.keys())
        if (target.has(k)) landed.set(k, screenRect(k, radiusOf(k), target.get(k)!));
    return landed;
  }
  function fit() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return false;
    size.w = r.width;
    size.h = r.height;
    return true;
  }
  observeSize(canvas, () => {
    const was = { ...size };
    if (fit() && nodeEls.size && (Math.abs(was.w - size.w) > 2 || Math.abs(was.h - size.h) > 2))
      arrange({ instant: true });
  });
  return {
    el,
    marks,
    select,
    enter,
    sync() {
      if (el.hidden) return;
      const before = nodeOf(focus),
        spot = before?.kind === 'act' ? before.name : null;
      rebuild();
      if (!nodeEls.has(focus)) focus = (spot && trail[trail.length - 2]) || 'core';
      trail = pathTo(focus);
      arrange();
      drawCrumbs();
    },
    rects() {
      return new Map([...nodeEls.keys()].map((k) => [k, screenRect(k, radiusOf(k))]));
    },
    /** The action in focus got another text. */
    renamed(from: string, to: string) {
      if (focus === from) focus = to;
    },
    get focus() {
      return focus;
    },
  };
}
