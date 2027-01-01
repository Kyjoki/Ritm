// Shared pieces of «Фокус»: glass controls and small motion helpers.
import { getFrame, h, icon, observeSize, reducedMotion, signal, svg, targetOf } from '../dom';

export const EASE = 'cubic-bezier(.22,1,.36,1)';

/** WAAPI wrapper that does nothing under reduced motion. */
export function play(
  el: Element | null,
  frames: Keyframe[],
  options: KeyframeAnimationOptions = {},
): Animation | null {
  if (reducedMotion() || !el) return null;
  return el.animate(frames, { duration: 420, easing: EASE, fill: 'backwards', ...options });
}

/** Re-render a keyed list and let the rows that stayed slide to their new places. */
export function flipList(list: HTMLElement, rebuild: () => void): void {
  const rows = () => [...list.children] as HTMLElement[];
  const before = new Map(rows().map((row) => [row.dataset.key, row.getBoundingClientRect().top]));
  rebuild();
  for (const row of rows()) {
    const top = before.get(row.dataset.key);
    if (top == null)
      play(row, [
        { opacity: 0, transform: 'translateY(-14px)', filter: 'blur(4px)' },
        { opacity: 1, transform: 'none', filter: 'blur(0)' },
      ]);
    else {
      const dy = top - row.getBoundingClientRect().top;
      if (Math.abs(dy) > 1)
        play(row, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380 });
    }
  }
}

/** Coloured squares that turn into circles (or back) while travelling between two places. */
export function morph(
  pairs: { from: DOMRect; to: DOMRect; color: string }[],
  toCircle: boolean,
): void {
  if (reducedMotion()) return;
  const home = getFrame().getBoundingClientRect();
  pairs.forEach(({ from, to, color }, i) => {
    const ghost = h('div', {
      class: 'ghost',
      style: `--c:${color};left:${to.left - home.left}px;top:${to.top - home.top}px;width:${to.width}px;height:${to.height}px`,
    });
    getFrame().append(ghost);
    const start = `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`;
    const square = 'inset(0 round 10%)',
      circle = 'inset(0 round 50%)';
    ghost.animate(
      [
        { transform: start, clipPath: toCircle ? square : circle, opacity: toCircle ? 0.55 : 0.9 },
        { opacity: 0.9, offset: 0.6 },
        { transform: 'none', clipPath: toCircle ? circle : square, opacity: 0 },
      ],
      { duration: 620, delay: i * 14, easing: EASE, fill: 'both' },
    ).onfinish = () => ghost.remove();
  });
}

/** Glass switch with one thumb that travels between the options. */
export function segment<T extends string>(
  label: string,
  items: { key: T; text: string; icon?: string }[],
  onPick: (key: T) => void,
) {
  const thumb = h('span', { class: 'seg-thumb', 'aria-hidden': 'true' });
  const buttons = items.map(({ key, icon: name, text }) =>
    h(
      'button',
      { type: 'button', 'data-key': key, title: text, onclick: () => onPick(key) },
      name ? icon(name) : null,
      h('span', { class: 'seg-label' }, text),
      h('span', { class: 'seg-count' }),
    ),
  );
  const el = h('div', { class: 'seg glass', role: 'group', 'aria-label': label }, thumb, buttons);
  let current: T | null = null;
  const place = () => {
    const on = buttons.find((b) => b.dataset.key === current);
    if (!on?.offsetWidth) return;
    thumb.style.width = `${on.offsetWidth}px`;
    thumb.style.transform = `translateX(${on.offsetLeft}px)`;
  };
  observeSize(el, place);
  return {
    el,
    button: (key: T) => buttons.find((b) => b.dataset.key === key)!,
    sync(key: T, counts: Partial<Record<T, number>> = {}) {
      const moved = current !== null && current !== key;
      current = key;
      buttons.forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.key === key));
        b.lastElementChild!.textContent = String(counts[b.dataset.key as T] || '');
      });
      place();
      if (moved)
        play(thumb, [{ scale: '1 1' }, { scale: '1.08 .84', offset: 0.35 }, { scale: '1 1' }], {
          duration: 440,
          fill: 'none',
        });
    },
  };
}

/** The highlight on glass follows the pointer. */
export function trackHighlight(): void {
  getFrame().addEventListener(
    'pointermove',
    (e) => {
      const glass = targetOf(e).closest<HTMLElement>('.glass');
      if (!glass) return;
      const r = glass.getBoundingClientRect();
      glass.style.setProperty('--mx', `${e.clientX - r.left}px`);
      glass.style.setProperty('--my', `${e.clientY - r.top}px`);
    },
    { passive: true, signal: signal() },
  );
}

/** Displacement map that bends whatever is under the edge of a rounded glass lens (Chromium only; others keep blur). */
export function lensFilter(size: number, radius: number): SVGSVGElement {
  const canvas = h('canvas', { width: size, height: size });
  const ctx = canvas.getContext('2d');
  if (!ctx) return svg('svg');
  const image = ctx.createImageData(size, size);
  const half = size / 2,
    bevel = 13;
  const edge = (px: number, py: number) => {
    const qx = Math.abs(px) - half + radius,
      qy = Math.abs(py) - half + radius;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  };
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      const cx = px + 0.5 - half,
        cy = py + 0.5 - half;
      const depth = Math.max(0, 1 + edge(cx, cy) / bevel) ** 2;
      const nx = edge(cx + 1, cy) - edge(cx - 1, cy),
        ny = edge(cx, cy + 1) - edge(cx, cy - 1);
      image.data.set(
        [128 - nx * 0.5 * depth * 127, 128 - ny * 0.5 * depth * 127, 128, 255],
        (py * size + px) * 4,
      );
    }
  ctx.putImageData(image, 0, 0);
  return svg(
    'svg',
    { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' },
    svg(
      'filter',
      {
        id: 'lens',
        x: 0,
        y: 0,
        width: size,
        height: size,
        filterUnits: 'userSpaceOnUse',
        primitiveUnits: 'userSpaceOnUse',
        'color-interpolation-filters': 'sRGB',
      },
      svg('feImage', {
        href: canvas.toDataURL(),
        x: 0,
        y: 0,
        width: size,
        height: size,
        result: 'map',
      }),
      svg('feDisplacementMap', {
        in: 'SourceGraphic',
        in2: 'map',
        scale: 22,
        xChannelSelector: 'R',
        yChannelSelector: 'G',
      }),
    ),
  );
}
