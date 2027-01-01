// Camera over a plain DOM world: drag with inertia, pinch, wheel zoom at the cursor, and glides.
import { inFrame, reducedMotion, signal, targetOf } from '../dom';
import type { Point } from './layout';

export interface View extends Point {
  z: number;
}
/** Part of the frame that is not covered by panels. */
export interface Free {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

const FOLLOW = 8.5; // how fast the camera closes the distance to its goal, per second
const DRAG_START = 6;
const Z_MIN = 0.35,
  Z_MAX = 2.6;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** `stage` receives the gestures, `world` is the element that moves. */
export function createCamera(
  stage: HTMLElement,
  world: HTMLElement,
  free: () => Free,
  onFrame: (cam: View) => void,
) {
  let cur: View = { x: 0, y: 0, z: 1 },
    goal: View = { ...cur },
    origin: { cx: number; cy: number } | null = null;
  let limits = { W: 1000, H: 800, zoom: true };
  let raf = 0,
    last = 0,
    dragged = false;

  function paint() {
    if (!origin) return;
    const { cx, cy } = origin;
    world.style.transform = `translate(${cx - cur.x * cur.z}px, ${cy - cur.y * cur.z}px) scale(${cur.z})`;
    onFrame(cur);
  }
  function frame(now: number) {
    if (!origin) return;
    const k = 1 - Math.exp(-Math.min(0.05, (now - last) / 1000) * FOLLOW);
    last = now;
    const f = free();
    origin = { cx: origin.cx + (f.cx - origin.cx) * k, cy: origin.cy + (f.cy - origin.cy) * k };
    cur = {
      x: cur.x + (goal.x - cur.x) * k,
      y: cur.y + (goal.y - cur.y) * k,
      z: cur.z * (goal.z / cur.z) ** k,
    };
    const rest =
      Math.hypot(goal.x - cur.x, goal.y - cur.y, f.cx - origin.cx, f.cy - origin.cy) * cur.z +
      Math.abs(goal.z - cur.z) * 400;
    if (rest < 0.3) return stop(f);
    paint();
    raf = requestAnimationFrame(frame);
  }
  function stop(f = free()) {
    cancelAnimationFrame(raf);
    raf = 0;
    cur = { ...goal };
    origin = { cx: f.cx, cy: f.cy };
    world.style.willChange = '';
    paint();
  }
  function run() {
    if (!origin || reducedMotion() || document.hidden) return stop();
    if (raf) return;
    world.style.willChange = 'transform';
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function bound(c: View): View {
    const f = free();
    const z = limits.zoom ? clamp(c.z, Z_MIN, Z_MAX) : 1;
    const x = limits.zoom ? limits.W / 2 : Math.max(0, (limits.W - f.w) / 2);
    const y = limits.zoom ? limits.H / 2 : Math.max(0, (limits.H - f.h) / 2);
    return { x: clamp(c.x, -x, x), y: clamp(c.y, -y, y), z };
  }
  const glide = (c: Partial<View>) => {
    goal = bound({ ...goal, ...c });
    run();
  };
  const jump = (c: Partial<View>) => {
    goal = bound({ ...goal, ...c });
    stop();
  };
  function zoomAt(factor: number, sx?: number, sy?: number) {
    const f = free();
    const px = (sx ?? f.cx) - f.cx,
      py = (sy ?? f.cy) - f.cy;
    const z = clamp(goal.z * factor, Z_MIN, Z_MAX);
    glide({ x: goal.x + px / goal.z - px / z, y: goal.y + py / goal.z - py / z, z });
  }

  const pointers = new Map<number, Point>();
  const options = { signal: signal() };
  options.signal.addEventListener('abort', () => cancelAnimationFrame(raf));
  let travel = 0,
    speed = { x: 0, y: 0 },
    stamp = 0;
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button || targetOf(e).closest('input')) return;
      if (!pointers.size) {
        travel = 0;
        dragged = false;
        speed = { x: 0, y: 0 };
      }
      pointers.set(e.pointerId, inFrame(e));
    },
    options,
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const other = [...pointers].find(([key]) => key !== e.pointerId)?.[1];
      const here = inFrame(e),
        dx = here.x - prev.x,
        dy = here.y - prev.y;
      pointers.set(e.pointerId, here);
      travel += Math.hypot(dx, dy);
      if (travel < DRAG_START) return;
      if (!dragged) {
        dragged = true;
        stage.classList.add('is-dragging');
        stage.setPointerCapture(e.pointerId);
      }
      if (other) {
        const before = Math.hypot(prev.x - other.x, prev.y - other.y),
          after = Math.hypot(here.x - other.x, here.y - other.y);
        if (limits.zoom && before > 0)
          zoomAt(after / before, (here.x + other.x) / 2, (here.y + other.y) / 2);
        jump({ x: goal.x - dx / 2 / goal.z, y: goal.y - dy / 2 / goal.z });
        return;
      }
      const dt = Math.max(8, e.timeStamp - stamp);
      stamp = e.timeStamp;
      speed = { x: speed.x * 0.6 + (dx / dt) * 0.4, y: speed.y * 0.6 + (dy / dt) * 0.4 };
      jump({ x: goal.x - dx / goal.z, y: goal.y - dy / goal.z });
    },
    options,
  );
  const end = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    stage.classList.remove('is-dragging');
    if (dragged && e.timeStamp - stamp < 60)
      glide({ x: goal.x - (speed.x * 130) / goal.z, y: goal.y - (speed.y * 130) / goal.z });
  };
  stage.addEventListener('pointerup', end, options);
  stage.addEventListener('pointercancel', end, options);
  // A drag that ends over a node must not select it.
  stage.addEventListener(
    'click',
    (e) => {
      if (dragged && e.detail) {
        e.stopPropagation();
        dragged = false;
      }
    },
    { ...options, capture: true },
  );
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (limits.zoom)
        zoomAt(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0016), inFrame(e).x, inFrame(e).y);
      else glide({ x: goal.x + (e.deltaX || e.deltaY) });
    },
    { ...options, passive: false },
  );

  return {
    glide,
    jump,
    zoomAt,
    limit: (next: typeof limits) => {
      limits = next;
    },
  };
}
