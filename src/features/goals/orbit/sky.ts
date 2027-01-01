// Two still layers of stars (dark) or light dust (light). They only shift with the camera.
import { getFrame, h } from '../dom';
import type { View } from './camera';

const EDGE = 140; // spare margin so that the parallax never shows a border
const LAYERS = [
  { density: 5200, size: 0.9, depth: 0.05 },
  { density: 21000, size: 1.5, depth: 0.12 },
];

/** Small seeded generator: the same sky on every visit. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let v = Math.imul(a ^ (a >>> 15), 1 | a);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSky(stage: HTMLElement) {
  const layers = LAYERS.map((o) => ({
    ...o,
    el: h('canvas', { class: 'sky', 'aria-hidden': 'true' }),
  }));
  stage.prepend(...layers.map((l) => l.el));
  function paint() {
    const dark = getFrame().dataset.theme === 'dark',
      ratio = Math.min(2, devicePixelRatio || 1);
    const width = getFrame().clientWidth + EDGE * 2,
      height = getFrame().clientHeight + EDGE * 2;
    layers.forEach(({ el, density, size }, i) => {
      el.width = width * ratio;
      el.height = height * ratio;
      el.style.cssText += `;width:${width}px;height:${height}px;left:${-EDGE}px;top:${-EDGE}px`;
      const ctx = el.getContext('2d'),
        rnd = random(7 + i * 31);
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      for (let n = (width * height) / density; n > 0; n--) {
        const x = rnd() * width,
          y = rnd() * height,
          bright = rnd() ** 2,
          r = size * (0.45 + bright * 0.8);
        ctx.fillStyle = dark
          ? `hsla(${255 + rnd() * 50}, 85%, 88%, ${0.16 + bright * 0.62})`
          : `hsla(${262 + rnd() * 30}, 62%, ${62 + rnd() * 12}%, ${0.1 + bright * 0.3})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
  paint();
  const near = (v: number) => Math.max(-EDGE, Math.min(EDGE, v));
  return {
    paint,
    move: (cam: View) =>
      layers.forEach(({ el, depth }) => {
        el.style.transform = `translate(${near(-cam.x * cam.z * depth)}px, ${near(-cam.y * cam.z * depth)}px)`;
      }),
  };
}
