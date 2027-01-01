import { targetOf } from '../dom';

export interface Cam {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Pan, pinch and wheel zoom over an svg viewBox; `cam` is kept by the caller between renders. */
export function attachCamera(el: SVGSVGElement, cam: Cam, onSelect: (key: string | null) => void) {
  const apply = () =>
    el.setAttribute('viewBox', `${cam.x - cam.w / 2} ${cam.y - cam.h / 2} ${cam.w} ${cam.h}`);
  const unit = () => {
    const r = el.getBoundingClientRect();
    return Math.max(cam.w / r.width, cam.h / r.height);
  };
  const zoom = (factor: number) => {
    const next = Math.min(2400, Math.max(320, cam.w * factor));
    cam.h *= next / cam.w;
    cam.w = next;
    apply();
  };
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = 0,
    pressed: string | null = null;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  el.addEventListener('pointerdown', (e) => {
    if (!pointers.size) {
      moved = 0;
      pressed = targetOf(e).closest<SVGElement>('[data-key]')?.dataset.key ?? null;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const before = pointers.size === 2 ? spread() : 0;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y;
    moved += Math.abs(dx) + Math.abs(dy);
    if (before) return zoom(before / spread());
    cam.x -= dx * unit();
    cam.y -= dy * unit();
    apply();
  });
  const end = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    if (e.type === 'pointerup' && moved < 8) onSelect(pressed);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.12 : 0.89);
    },
    { passive: false },
  );
  apply();
  return zoom;
}
