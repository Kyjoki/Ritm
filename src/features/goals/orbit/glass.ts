// Liquid glass: an edge lens bends what is behind the control (Chromium only, others keep the blur),
// and a specular highlight on every glass rim follows the pointer.
import { getFrame, observeSize, signal, svg } from '../dom';

const LENS = 15; // width of the bent rim, px
const STRENGTH = 34;
type Brands = { userAgentData?: { brands?: { brand: string }[] } };
const canBend = () =>
  !!(navigator as Brands).userAgentData?.brands?.some((b) => b.brand === 'Chromium') &&
  CSS.supports('backdrop-filter', 'url(#a)') &&
  !matchMedia('(prefers-reduced-transparency: reduce)').matches;

/** Displacement map of a rounded rectangle: red pushes sideways, green up and down. */
function lensMap(width: number, height: number, radius: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const image = ctx.createImageData(width, height);
  const r = Math.min(radius, width / 2, height / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - width / 2,
        py = y + 0.5 - height / 2;
      const qx = Math.max(0, Math.abs(px) - (width / 2 - r)),
        qy = Math.max(0, Math.abs(py) - (height / 2 - r));
      const corner = Math.hypot(qx, qy);
      const edge =
        qx || qy ? r - corner : Math.min(width / 2 - Math.abs(px), height / 2 - Math.abs(py));
      const force = edge < LENS ? (1 - Math.max(0, edge) / LENS) ** 2 : 0;
      const nx = corner ? (Math.sign(px) * qx) / corner : 0,
        ny = corner ? (Math.sign(py) * qy) / corner : 0;
      const at = (y * width + x) * 4;
      image.data[at] = 128 - nx * force * 127;
      image.data[at + 1] = 128 - ny * force * 127;
      image.data[at + 2] = 128;
      image.data[at + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function liquidGlass() {
  const bend = canBend();
  const defs = svg('svg', {
    width: 0,
    height: 0,
    style: 'position:absolute',
    'aria-hidden': 'true',
  });
  getFrame().append(defs);
  let count = 0;
  function lens(el: HTMLElement) {
    const width = el.offsetWidth,
      height = el.offsetHeight;
    if (!width || !height || el.dataset.lens === `${width}x${height}`) return;
    el.dataset.lens = `${width}x${height}`;
    const name = (el.dataset.lensId ??= `lens-${count++}`);
    defs.querySelector(`#${name}`)?.remove();
    const href = lensMap(width, height, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0);
    defs.append(
      svg(
        'filter',
        {
          id: name,
          x: 0,
          y: 0,
          width,
          height,
          filterUnits: 'userSpaceOnUse',
          primitiveUnits: 'userSpaceOnUse',
          'color-interpolation-filters': 'sRGB',
        },
        svg('feImage', {
          href,
          x: 0,
          y: 0,
          width,
          height,
          result: 'map',
          preserveAspectRatio: 'none',
        }),
        svg('feDisplacementMap', {
          in: 'SourceGraphic',
          in2: 'map',
          scale: STRENGTH,
          xChannelSelector: 'R',
          yChannelSelector: 'G',
        }),
      ),
    );
    el.style.setProperty('--bend', `url(#${name})`);
  }
  let queued = false,
    point = { clientX: 0, clientY: 0 };
  getFrame().addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      point = { clientX: e.clientX, clientY: e.clientY };
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        getFrame()
          .querySelectorAll<HTMLElement>('.glass')
          .forEach((el) => {
            const box = el.getBoundingClientRect();
            el.style.setProperty('--mx', `${point.clientX - box.left}px`);
            el.style.setProperty('--my', `${point.clientY - box.top}px`);
          });
      });
    },
    { passive: true, signal: signal() },
  );
  return {
    watch: (el: HTMLElement) => {
      if (bend) observeSize(el, () => lens(el));
    },
  };
}
