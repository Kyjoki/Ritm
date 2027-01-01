// Pure geometry: where every body sits in the graph, in the table and around the goals.
// A "cap" is the measured caption {w, h}; x/y is always the centre of the round part.
export interface Point {
  x: number;
  y: number;
}
export interface Cap {
  w: number;
  h: number;
}
interface Ring {
  rx: number;
  ry: number;
}
export interface Layout {
  W: number;
  H: number;
  pos: Map<string, Point>;
  rings: Ring[];
  tile?: Cap;
}
interface Body extends Point {
  key: string;
  r: number;
  cap: Cap;
  lift?: number;
  fixed?: boolean;
  tx?: number;
  ty?: number;
}
const TAU = Math.PI * 2;
const GAP = 7;
const STEPS = 420;
const FILL = 0.62; // share of the space that bodies may cover before it has to grow

const boxOf = (n: Body) => ({
  l: n.x - Math.max(n.r, n.cap.w / 2),
  r: n.x + Math.max(n.r, n.cap.w / 2),
  t: n.y - n.r,
  b: n.y + n.r + (n.cap.h ? n.cap.h + (n.lift ?? 0) : 0),
});

/** Push overlapping boxes apart while a fading spring holds each one near its target. */
function relax(nodes: Body[], W: number, H: number): number {
  const calm = STEPS * 0.7; // the springs are off after this step
  // Half sizes and how far the middle of the box lies below the sphere: none of it changes in the loop.
  const half = nodes.map((n) => {
    const b = boxOf(n);
    return { w: (b.r - b.l) / 2, h: (b.b - b.t) / 2, down: (b.t + b.b) / 2 - n.y };
  });
  let worst = 0;
  for (let step = 0; step < STEPS; step++) {
    const pull = 0.06 * (1 - step / calm);
    worst = 0;
    for (const n of nodes) {
      if (n.fixed) continue;
      if (pull > 0) {
        n.x += ((n.tx ?? n.x) - n.x) * pull;
        n.y += ((n.ty ?? n.y) - n.y) * pull;
      }
      const b = boxOf(n);
      if (b.l < -W / 2) n.x += -W / 2 - b.l;
      if (b.r > W / 2) n.x -= b.r - W / 2;
      if (b.t < -H / 2) n.y += -H / 2 - b.t;
      if (b.b > H / 2) n.y -= b.b - H / 2;
    }
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i],
        sa = half[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const c = nodes[j],
          sc = half[j];
        const dx = a.x - c.x,
          ox = sa.w + sc.w + GAP - Math.abs(dx);
        if (ox <= 0 || (a.fixed && c.fixed)) continue;
        const dy = a.y + sa.down - c.y - sc.down,
          oy = sa.h + sc.h + GAP - Math.abs(dy);
        if (oy <= 0) continue;
        worst = Math.max(worst, Math.min(ox, oy));
        const share = (a.fixed || c.fixed ? 1 : 0.5) * 0.6;
        const mx = ox < oy ? ox * share * (Math.sign(dx) || 1) : 0,
          my = ox < oy ? 0 : oy * share * (Math.sign(dy) || 1);
        if (!a.fixed) {
          a.x += mx;
          a.y += my;
        }
        if (!c.fixed) {
          c.x -= mx;
          c.y -= my;
        }
      }
    }
    if (worst === 0 && pull <= 0) break;
  }
  return worst;
}

/** Each direction gets a slice of the circle that grows with its number of actions. */
function slices(counts: number[]) {
  const weights = counts.map((n) => 1.7 + n);
  const total = weights.reduce((a, b) => a + b, 0);
  let at = -Math.PI / 2 - (weights[0] / total) * (TAU / 2);
  return weights.map((v) => {
    const size = (v / total) * TAU;
    const mid = at + size / 2;
    at += size;
    return { mid, size };
  });
}

const at = (angle: number, rx: number, ry: number): Point => ({
  x: Math.cos(angle) * rx,
  y: Math.sin(angle) * ry,
});

/** Grow the space until nothing touches anything else. */
function settle(W: number, H: number, build: (w: number, h: number) => Body[]): Layout {
  let nodes = build(W, H);
  const area = nodes.reduce((sum, n) => {
    const b = boxOf(n);
    return sum + (b.r - b.l + GAP) * (b.b - b.t + GAP);
  }, 0);
  let scale = Math.max(1, Math.sqrt(area / (W * H * FILL)));
  for (let tries = 0; tries < 14; tries++) {
    nodes = build(W * scale, H * scale);
    if (relax(nodes, W * scale, H * scale) < GAP - 1) break;
    scale *= 1.05;
  }
  return {
    W: W * scale,
    H: H * scale,
    rings: [],
    pos: new Map(nodes.map((n) => [n.key, { x: n.x, y: n.y }])),
  };
}

interface GraphInput {
  W: number;
  H: number;
  small: boolean;
  dirCaps: Cap[];
  acts: { id: string; home: number; cap: Cap }[];
}
export function graphLayout(o: GraphInput): Layout {
  const counts = o.dirCaps.map((_, d) => o.acts.filter((a) => a.home === d).length);
  const cut = slices(counts);
  const dirR = o.small ? 36 : 38;
  const dirRing = { rx: 0.27, ry: 0.27 },
    actRing = { rx: 0.435, ry: 0.42 };
  const out = settle(o.W, o.H, (W, H) => {
    const nodes: Body[] = [{ key: 'core', x: 0, y: 0, r: 88, cap: { w: 0, h: 0 }, fixed: true }];
    cut.forEach((c, d) => {
      const p = at(c.mid, W * dirRing.rx, H * dirRing.ry);
      nodes.push({
        key: `d:${d}`,
        ...p,
        tx: p.x,
        ty: p.y,
        r: dirR,
        cap: o.dirCaps[d],
        lift: 8,
        fixed: true,
      });
      const own = o.acts.filter((a) => a.home === d);
      own.forEach((a, i) => {
        const angle = c.mid + ((i + 0.5) / own.length - 0.5) * c.size * 0.96;
        const far = i % 2 ? 1.1 : 0.95;
        const q = at(angle, W * actRing.rx * far, H * actRing.ry * far);
        nodes.push({ key: `a:${a.id}`, ...q, tx: q.x, ty: q.y, r: 20, cap: a.cap, lift: 5 });
      });
    });
    return nodes;
  });
  const ring = (k: Ring): Ring => ({ rx: out.W * k.rx, ry: out.H * k.ry });
  return { ...out, rings: [ring(dirRing), ring(actRing)] };
}

/** Eight columns; the spheres are the column heads and the centre goal hangs above them. */
export function tableLayout({ W, H, small }: { W: number; H: number; small: boolean }): Layout {
  const colW = small ? 138 : W / 8;
  const width = colW * 8;
  const top = -H / 2;
  const coreY = top + 28,
    headY = top + (small ? 98 : 104),
    firstRow = headY + (small ? 62 : 66);
  const rowH = Math.min(80, Math.max(small ? 50 : 48, (H / 2 - firstRow) / 8));
  const colX = (d: number) => -width / 2 + colW * (d + 0.5);
  const pos = new Map<string, Point>([['core', { x: small ? -width / 2 + 36 : -52, y: coreY }]]);
  for (let d = 0; d < 8; d++) {
    pos.set(`d:${d}`, { x: colX(d), y: headY });
    for (let s = 0; s < 8; s++)
      pos.set(`s:${d}:${s}`, { x: colX(d), y: firstRow + rowH * (s + 0.5) });
  }
  return { W: width, H, pos, rings: [], tile: { w: colW - 8, h: rowH - 6 } };
}

const SEATS = 16;
/** A wish keeps its place on the far orbit when others come and go. */
function seatOf(key: string, taken: Set<number>): number {
  let seat = [...key].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7) % SEATS;
  for (let n = 0; taken.has(seat) && n < SEATS; n++) seat = (seat + 5) % SEATS;
  taken.add(seat);
  return seat;
}

interface GoalsInput {
  W: number;
  H: number;
  small: boolean;
  dirCaps: Cap[];
  moons: { id: string; home: number }[];
  goals: { key: string; d: number; cap: Cap }[];
  wishes: { key: string; cap: Cap }[];
}
/** Goals circle outside their direction, wishes on the far, still unattached orbit. */
export function goalsLayout({ W, H, small, dirCaps, moons, goals, wishes }: GoalsInput): Layout {
  const dirRing = { rx: small ? 0.28 : 0.25, ry: 0.27 },
    goalRing = { rx: 0.4, ry: small ? 0.45 : 0.42 };
  const r = small ? 16 : 26;
  const none = { w: 0, h: 0 };
  const out = settle(W, H, (w, h) => {
    const nodes: Body[] = [{ key: 'core', x: 0, y: 0, r: small ? 42 : 78, cap: none, fixed: true }];
    for (let d = 0; d < 8; d++) {
      const p = at(-Math.PI / 2 + (d / 8) * TAU, w * dirRing.rx, h * dirRing.ry);
      nodes.push({ key: `d:${d}`, ...p, r, cap: small ? none : dirCaps[d], lift: 8, fixed: true });
    }
    goals.forEach((g, i) => {
      const same = goals.slice(0, i).filter((x) => x.d === g.d).length;
      const p = at(-Math.PI / 2 + (g.d / 8) * TAU + same * 0.22, w * goalRing.rx, h * goalRing.ry);
      nodes.push({
        key: g.key,
        ...p,
        tx: p.x,
        ty: p.y,
        r: small ? 17 : 21,
        cap: small ? none : g.cap,
        lift: 7,
      });
    });
    const taken = new Set<number>();
    wishes.forEach((g) => {
      const seat = seatOf(g.key, taken);
      const p = at(-Math.PI / 2 + ((seat + 0.5) / SEATS) * TAU, w * 0.46, h * 0.46);
      nodes.push({
        key: g.key,
        ...p,
        tx: p.x,
        ty: p.y,
        r: small ? 17 : 21,
        cap: small ? none : g.cap,
        lift: 7,
      });
    });
    return nodes;
  });
  const pos = new Map(out.pos);
  const seen: Record<number, number> = {};
  moons.forEach((m) => {
    const p = out.pos.get(`d:${m.home}`)!,
      i = seen[m.home] ?? 0;
    seen[m.home] = i + 1;
    const q = at(Math.atan2(p.y, p.x) - Math.PI + (i + 0.5) * 0.62 - 0.9, r + 15, r + 15);
    pos.set(`a:${m.id}`, { x: p.x + q.x, y: p.y + q.y });
  });
  const ring = (k: Ring): Ring => ({ rx: out.W * k.rx, ry: out.H * k.ry });
  return { ...out, pos, rings: [ring(dirRing), ring(goalRing)] };
}

/** Curved link. `bend` leans the curve sideways; vertical links are used in the table. */
export function curve(
  a: Point,
  b: Point,
  { bend = 0.14, vertical = false }: { bend?: number; vertical?: boolean } = {},
): string {
  const f = (v: number) => v.toFixed(1);
  if (vertical) {
    const my = (a.y + b.y) / 2;
    return `M${f(a.x)} ${f(a.y)}C${f(a.x)} ${f(my)} ${f(b.x)} ${f(my)} ${f(b.x)} ${f(b.y)}`;
  }
  const dx = b.x - a.x,
    dy = b.y - a.y;
  return `M${f(a.x)} ${f(a.y)}Q${f(a.x + dx / 2 - dy * bend)} ${f(a.y + dy / 2 + dx * bend)} ${f(b.x)} ${f(b.y)}`;
}
