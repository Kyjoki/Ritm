// Where every node of the web stands when one of them is in the middle. Pure functions, no DOM.
import { actionList, dirName, isIn } from '../model';

export interface WebNode {
  key: string;
  kind: 'core' | 'dir' | 'act';
  name: string;
  d: number;
  id: string;
  width?: number;
}
export interface WebLink {
  a: string;
  b: string;
  d: number;
  soft?: boolean;
}
export interface Web {
  nodes: WebNode[];
  links: WebLink[];
}
interface Box {
  w: number;
  top: number;
  bottom: number;
}
export interface Spot {
  x: number;
  y: number;
  depth: number;
}
interface Placed extends Spot {
  box: Box;
  give: number;
}
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Directions in the order they sit around the centre square, clockwise from the top. */
const RING = [1, 2, 4, 7, 6, 5, 3, 0];
const ringAngle = (d: number) => -Math.PI / 2 + RING.indexOf(d) * (Math.PI / 4);
let measure: CanvasRenderingContext2D | null = null;
function textWidth(text: string, size: number, weight: number): number {
  measure ??= document.createElement('canvas').getContext('2d');
  if (!measure) return text.length * size * 0.6;
  measure.font = `${weight} ${size}px Inter, sans-serif`;
  return measure.measureText(text).width;
}

/** Break a caption into at most `max` lines of about `chars` characters. */
export function wrap(text: string, chars: number, max = 2): string[] {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const line = lines[lines.length - 1];
    if (!line) lines[lines.length - 1] = word;
    else if ((line + ' ' + word).length <= chars) lines[lines.length - 1] = `${line} ${word}`;
    else lines.push(word);
  }
  const kept = lines
    .slice(0, max)
    .map((line) => (line.length > chars + 6 ? `${line.slice(0, chars + 5)}…` : line));
  if (lines.length > max) kept[max - 1] = `${kept[max - 1].slice(0, chars)}…`;
  return kept;
}

/** The chosen node shows its whole name. */
export const wrapFocus = (name: string): string[] => wrap(name, 22, 4);

/** Nodes and links of the whole map. Link `soft` means «ещё влияет на». */
export function buildWeb(): Web {
  const nodes: WebNode[] = [{ key: 'core', kind: 'core', name: dirName(-1), d: -1, id: '' }];
  const links: WebLink[] = [];
  for (const d of RING) {
    nodes.push({ key: `d${d}`, kind: 'dir', name: dirName(d), d, id: '' });
    links.push({ a: 'core', b: `d${d}`, d });
  }
  for (const a of actionList()) {
    const key = `a:${a.id}`;
    nodes.push({ key, kind: 'act', name: a.name, d: a.home, id: a.id });
    for (const d of a.dirs) links.push({ a: `d${d}`, b: key, d, soft: !isIn(d, a.id) });
  }
  return { nodes, links };
}

function box(node: WebNode, focused: boolean): Box {
  if (focused) {
    const lines = wrapFocus(node.name);
    const widest = Math.max(...lines.map((line) => textWidth(line, 22, 650)));
    return { w: Math.max(140, widest + 16), top: -66, bottom: 80 + lines.length * 24 };
  }
  if (node.kind === 'core')
    return { w: Math.max(92, textWidth(node.name, 15, 650) + 12), top: -46, bottom: 68 };
  if (node.kind === 'dir') return { w: textWidth(node.name, 14, 600) + 58, top: -24, bottom: 24 };
  const lines = wrap(node.name, 15);
  return {
    w: Math.max(44, ...lines.map((l) => textWidth(l, 12.5, 500))) + 8,
    top: -23,
    bottom: 27 + lines.length * 15,
  };
}

/** Distance from the focus and a tree of who leads to whom; an action hangs on its own direction before the ones it affects. */
function walk(web: Web, focus: string) {
  const near = new Map<string, { key: string; soft?: boolean }[]>(
    web.nodes.map((n) => [n.key, []]),
  );
  for (const { a, b, soft } of web.links) {
    near.get(a)!.push({ key: b, soft });
    near.get(b)!.push({ key: a, soft });
  }
  const depth = new Map([[focus, 0]]),
    kids = new Map<string, string[]>(web.nodes.map((n) => [n.key, []])),
    via = new Map<string, string>();
  for (let level = [focus]; level.length;) {
    const next: string[] = [];
    for (const wantSoft of [false, true])
      for (const key of level)
        for (const { key: other, soft } of near.get(key)!) {
          if (depth.has(other) || Boolean(soft) !== wantSoft) continue;
          depth.set(other, depth.get(key)! + 1);
          via.set(other, key);
          kids.get(key)!.push(other);
          next.push(other);
        }
    level = next;
  }
  return { kids, via };
}
function separate(items: Placed[], bounds: { w: number; h: number; depth: number }) {
  for (let round = 0; round < 420; round++) {
    let clean = true;
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const p = items[i],
          q = items[j];
        const px = (p.box.w + q.box.w) / 2 + 8 - Math.abs(p.x - q.x);
        const pMid = p.y + (p.box.top + p.box.bottom) / 2,
          qMid = q.y + (q.box.top + q.box.bottom) / 2;
        const py =
          (p.box.bottom - p.box.top + q.box.bottom - q.box.top) / 2 + 5 - Math.abs(pMid - qMid);
        if (px <= 0 || py <= 0) continue;
        clean = false;
        const total = p.give + q.give || 1;
        if (px < py * 0.9) {
          const s = (p.x < q.x ? -1 : 1) * px * 0.55;
          p.x += s * (p.give / total);
          q.x -= s * (q.give / total);
        } else {
          const s = (pMid < qMid ? -1 : 1) * py * 0.55;
          p.y += s * (p.give / total);
          q.y -= s * (q.give / total);
        }
      }
    for (const n of items) {
      if (!n.give || n.depth > bounds.depth) continue;
      const mx = bounds.w / 2 - n.box.w / 2 - 14;
      n.x = Math.min(mx, Math.max(-mx, n.x));
      n.y = Math.min(
        bounds.h / 2 - n.box.bottom - 12,
        Math.max(-bounds.h / 2 - n.box.top + 12, n.y),
      );
    }
    if (clean) break;
  }
}

/** `controls` are floating panels that nodes keep clear of. */
export function layout(
  web: Web,
  focus: string,
  w: number,
  h: number,
  controls: Area[] = [],
): Map<string, Spot> {
  const { kids, via } = walk(web, focus);
  const byKey = new Map(web.nodes.map((n) => [n.key, n]));
  const whole = focus === 'core';
  const reach = whole ? [0, 0.36, 0.72, 0.93] : [0, 0.46, 0.84, 1.24, 1.5, 1.7];
  const weight = (key: string): number =>
    Math.max(
      1,
      kids.get(key)!.reduce((sum, kid) => sum + weight(kid), 0),
    );
  const placed = new Map<string, Placed>();
  const spread = (key: string, from: number, to: number, level: number) => {
    const mid = (from + to) / 2,
      r = reach[Math.min(level, reach.length - 1)];
    placed.set(key, {
      x: Math.cos(mid) * r * (w / 2),
      y: Math.sin(mid) * r * (h / 2),
      depth: level,
      box: box(byKey.get(key)!, key === focus),
      give: level === 0 ? 0 : whole && level === 1 ? 0.35 : level,
    });
    const list = kids.get(key)!,
      soft = list.map((kid) => weight(kid) ** (level ? 0.8 : 0.55));
    const sum = soft.reduce((p, q) => p + q, 0);
    let at = from;
    list.forEach((kid, i) => {
      const next = at + ((to - from) * soft[i]) / sum;
      spread(kid, at, next, level + 1);
      at = next;
    });
  };
  spread(focus, 0, Math.PI * 2, 0);
  // Turn the web so that the way back to the centre goal points where the centre really is on the board.
  let turn = 0;
  const angleOf = (key: string) => {
    const p = placed.get(key)!;
    return Math.atan2(p.y / h, p.x / w);
  };
  if (whole) turn = -Math.PI / 2 - angleOf(kids.get('core')![0]);
  else {
    let hop = 'core';
    while (via.get(hop) !== focus) hop = via.get(hop)!;
    turn = ringAngle(byKey.get(focus)!.d) + Math.PI - angleOf(hop);
  }
  for (const [key, p] of placed) {
    if (key === focus) continue;
    const r = Math.hypot(p.x / (w / 2), p.y / (h / 2)),
      angle = angleOf(key) + turn;
    p.x = Math.cos(angle) * r * (w / 2);
    p.y = Math.sin(angle) * r * (h / 2);
  }
  const fixed = controls.map((c) => ({
    x: c.x,
    y: c.y,
    depth: 0,
    give: 0,
    box: { w: c.w, top: -c.h / 2, bottom: c.h / 2 },
  }));
  separate([...placed.values(), ...fixed], { w, h, depth: whole ? 9 : 2 });
  return placed;
}
